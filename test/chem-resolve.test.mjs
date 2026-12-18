import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveQuery } from '../chem/resolve.js';

// Network is stubbed: each route answers one upstream endpoint the way it was observed to
// answer on 2026-12-11 (PubChem: CID 0 for an unknown SMILES, 404 for an unknown name or a
// missing 3D record; OPSIN: 404 for an unparseable name; RCSB search: 204 for no hits).
const CAFFEINE_SDF = readFileSync(new URL('./fixtures/caffeine.sdf', import.meta.url), 'utf8');
const HEM_SDF = readFileSync(new URL('./fixtures/HEM_ideal.sdf', import.meta.url), 'utf8');

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (body, status = 200) => new Response(body, { status });
const notFound = () => text('Status: 404', 404);

function stubNetwork({ pubchemByName = {}, pubchemBySmiles = {}, sdf3d = {}, opsin = {}, rcsb = {}, ccd = {} }) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? new URLSearchParams(String(init.body)) : null;
    if (u.includes('/compound/name/property/')) {
      calls.push('pubchem:name');
      const hit = pubchemByName[body.get('name')];
      return hit ? json({ PropertyTable: { Properties: [hit] } }) : notFound();
    }
    if (u.includes('/compound/smiles/property/')) {
      calls.push('pubchem:smiles');
      const hit = pubchemBySmiles[body.get('smiles')];
      return json({ PropertyTable: { Properties: [hit ?? { CID: 0 }] } });
    }
    let m = /\/compound\/cid\/(\d+)\/SDF\?record_type=3d/.exec(u);
    if (m) { calls.push(`pubchem:sdf:${m[1]}`); return sdf3d[m[1]] ? text(sdf3d[m[1]]) : notFound(); }
    m = /opsin\/ws\/(.+)\.smi$/.exec(u);
    if (m) { calls.push('opsin'); const s = opsin[decodeURIComponent(m[1])]; return s ? text(s) : notFound(); }
    if (u.includes('search.rcsb.org')) {
      calls.push('rcsb:search');
      const smiles = JSON.parse(init.body).query.parameters.value;
      const id = rcsb[smiles];
      return id ? json({ result_set: [{ identifier: id, score: 1 }] }) : text('', 204);
    }
    m = /ligands\/download\/(\w+)_ideal\.sdf$/.exec(u);
    if (m) { calls.push(`ccd:${m[1]}`); return ccd[m[1]] ? text(ccd[m[1]]) : notFound(); }
    throw new Error(`unexpected request ${u}`);
  };
  return { fetch, calls };
}

const fakeGenerated = (elements) => ({
  elements,
  positions: elements.flatMap((_, k) => [k * 1.5, 0, 0]),
  bonds: elements.slice(1).map((_, k) => [k, k + 1, 1]),
});

function stubGenerate(elements = ['C', 'C', 'O']) {
  const calls = [];
  return { calls, generate: async (smiles) => { calls.push(smiles); return fakeGenerated(elements); } };
}

test('a common name found in PubChem with a 3D record uses it and nothing else', async () => {
  // When resolve order regresses, a simple query fires OPSIN, RCSB or a 10 s generation it never needed.
  const net = stubNetwork({
    pubchemByName: { caffeine: { CID: 2519, Title: 'Caffeine', SMILES: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C' } },
    sdf3d: { 2519: CAFFEINE_SDF },
  });
  const gen = stubGenerate();
  const r = await resolveQuery('caffeine', { fetch: net.fetch, generate: gen.generate });
  assert.deepEqual(net.calls, ['pubchem:name', 'pubchem:sdf:2519']);
  assert.equal(gen.calls.length, 0);
  assert.deepEqual(r.source, { kind: 'pubchem', ref: '2519' });
  assert.equal(r.name, 'Caffeine');
  assert.equal(r.elements.length, 24);
  assert.equal(r.bonds.length, 25);
});

test('a name PubChem lacks goes to OPSIN, then down the SMILES path to generation', async () => {
  // When the OPSIN fallback breaks, systematic IUPAC names that PubChem does not list cannot be resolved.
  const name = '4-(2-chloroethyl)-3-methylheptan-2-one';
  const net = stubNetwork({ opsin: { [name]: 'ClCCC(C(C(C)=O)C)CCC' } });
  const gen = stubGenerate();
  const stages = [];
  const r = await resolveQuery(name, { fetch: net.fetch, generate: gen.generate, onProgress: (p) => stages.push(p.stage) });
  assert.deepEqual(net.calls, ['pubchem:name', 'opsin', 'pubchem:smiles', 'rcsb:search']);
  assert.deepEqual(gen.calls, ['ClCCC(C(C(C)=O)C)CCC']);
  assert.deepEqual(r.source, { kind: 'generated', ref: 'ClCCC(C(C(C)=O)C)CCC' });
  assert.equal(r.name, name);
  assert.deepEqual([...new Set(stages)], ['pubchem', 'opsin', 'rcsb', 'generate']);
});

test('a PubChem hit with no 3D record (over ~50 heavy atoms) falls to the PDB CCD ideal structure', async () => {
  // When PubChem 404s on the 3D record, a large molecule the PDB knows must come from the CCD rather than a slow generation.
  const net = stubNetwork({
    pubchemByName: { heme: { CID: 26945, Title: 'Heme', SMILES: 'HEMESMILES' } },
    rcsb: { HEMESMILES: 'HEM' },
    ccd: { HEM: HEM_SDF },
  });
  const gen = stubGenerate();
  const r = await resolveQuery('heme', { fetch: net.fetch, generate: gen.generate });
  assert.deepEqual(net.calls, ['pubchem:name', 'pubchem:sdf:26945', 'rcsb:search', 'ccd:HEM']);
  assert.deepEqual(r.source, { kind: 'pdb-ccd', ref: 'HEM' });
  assert.ok(r.elements.includes('Fe'));
  assert.equal(r.warnings.length, 0, 'a CCD metal complex is curated, so no generated-metal warning');
});

test('SMILES input skips the name lookup and OPSIN', async () => {
  // When SMILES detection fails, SMILES are sent to name services, which miss, and the user gets "not found".
  const smiles = 'CC(=O)Oc1ccccc1C(=O)O';
  const net = stubNetwork({ pubchemBySmiles: { [smiles]: { CID: 2244, Title: 'Aspirin', SMILES: 'CC(=O)OC1=CC=CC=C1C(=O)O' } }, sdf3d: { 2244: CAFFEINE_SDF } });
  const r = await resolveQuery(smiles, { fetch: net.fetch, generate: stubGenerate().generate });
  assert.deepEqual(net.calls, ['pubchem:smiles', 'pubchem:sdf:2244']);
  assert.equal(r.name, 'Aspirin');
});

test('a generated structure containing a transition metal carries a file-import warning', async () => {
  // When the warning is lost, users get a ferrocene with a loose Fe atom and no hint why.
  const net = stubNetwork({});
  const r = await resolveQuery('[Fe]', { fetch: net.fetch, generate: stubGenerate(['Fe', 'C', 'C']).generate });
  assert.equal(r.source.kind, 'generated');
  assert.ok(r.warnings.some((w) => /metal/i.test(w) && /file/i.test(w)), r.warnings.join('; '));
});

test('when every source misses, the error names the sources that were tried', async () => {
  // When the not-found message is vague, the user cannot tell a typo from a network failure.
  const net = stubNetwork({});
  await assert.rejects(resolveQuery('notamolecule', { fetch: net.fetch, generate: stubGenerate().generate }), (e) => {
    assert.match(e.message, /PubChem/);
    assert.match(e.message, /OPSIN/);
    return true;
  });
});

test('a network failure at one source is reported, and the chain continues', async () => {
  // When PubChem is down, OPSIN plus generation can still answer, and the outage is named rather than hidden.
  const net = stubNetwork({ opsin: { ethanol: 'CCO' } });
  const flaky = async (url, init) => {
    if (String(url).includes('pubchem')) throw new TypeError('Failed to fetch');
    return net.fetch(url, init);
  };
  const r = await resolveQuery('ethanol', { fetch: flaky, generate: stubGenerate().generate });
  assert.equal(r.source.kind, 'generated');
  assert.ok(r.warnings.some((w) => /PubChem/.test(w)), r.warnings.join('; '));
});

test('cancelling stops the chain before generation', async () => {
  // When cancel is ignored, a cancelled search still burns up to 90 s of CPU in generation.
  const controller = new AbortController();
  const net = stubNetwork({ opsin: { ethanol: 'CCO' } });
  const gen = stubGenerate();
  const fetch = async (url, init) => {
    const res = await net.fetch(url, init);
    if (String(url).includes('opsin')) controller.abort();
    return res;
  };
  await assert.rejects(resolveQuery('ethanol', { fetch, generate: gen.generate, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(gen.calls.length, 0);
});

test('the result is centred on its centroid and rounded to 3 dp', async () => {
  // When centring is skipped, molecules orbit an off-centre pivot as they spin in the engine.
  const r = await resolveQuery('CCO', { fetch: stubNetwork({}).fetch, generate: stubGenerate().generate });
  const n = r.elements.length;
  for (let k = 0; k < 3; k++) {
    const mean = r.positions.filter((_, i) => i % 3 === k).reduce((a, b) => a + b, 0) / n;
    assert.ok(Math.abs(mean) < 1e-3, `axis ${k} mean ${mean}`);
  }
  assert.ok(r.positions.every((x) => Math.round(x * 1000) / 1000 === x));
});
