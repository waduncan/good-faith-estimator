import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { registerPublicRoutes } from '../src/routes/public.js';

function database() {
  const responses = [
    [{ organization: { name: 'Test Hospital', phone: '555-0101' }, location: { name: 'Test Location', city: 'Huntsville', state: 'AL', postalCode: '35801', activeImportId: 'import-1' } }],
    [{ name: 'CT Neck' }],
    [{ id: 'service-1', cptCode: '70490', description: 'CT Neck', grossCharge: '100.00' }],
  ];
  return { db: { select() {
    const rows = responses.shift();
    assert.ok(rows, 'unexpected database query');
    const query = {
      from: () => query, innerJoin: () => query, where: () => query,
      limit: async () => rows,
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    };
    return query;
  } } };
}

const payload = {
  selfPayConfirmed: true, locationId: 'location-1', appointmentTypeId: 'appointment-1',
  patient: { name: 'Test Patient', dateOfBirth: '1980-01-01' }, serviceDate: '2027-01-15',
  serviceIds: ['service-1'], separateServices: 'Pre-procedure blood work',
  separateServicesInstructions: 'Call the laboratory at 555-0110 to request an estimate.',
};

test('PDF endpoint carries separate services and instructions through to the document', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await registerPublicRoutes(app, database());
  const result = await app.inject({ method: 'POST', url: '/api/estimates/pdf', payload });
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers['content-type'], 'application/pdf');
  assert.match(result.body, /Call the laboratory at 555-0110/);
  assert.match(result.body, /Pre-procedure blood work/);
  assert.match(result.body, /TOTAL EXPECTED CHARGES: \$100.00/);
});

test('rejects malformed or oversized separate-service fields instead of silently losing content', async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  await registerPublicRoutes(app, {});
  for (const field of ['separateServices', 'separateServicesInstructions']) {
    for (const value of [[], {}, 'x'.repeat(2001)]) {
      const result = await app.inject({ method: 'POST', url: '/api/estimates/pdf', payload: { ...payload, [field]: value } });
      assert.equal(result.statusCode, 400);
      assert.match(result.json().error, new RegExp(field));
    }
  }
});
