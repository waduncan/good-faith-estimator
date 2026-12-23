import assert from 'node:assert/strict';
import test from 'node:test';
import { createEstimatePdf } from '../src/services/pdf.js';

function estimate(overrides = {}) {
  return {
    reference: 'GFE-TEST-1234', estimateDate: '2026-11-12', serviceDate: '2026-12-01',
    patient: { name: 'Test Patient', dateOfBirth: '1980-01-01', address: '1 Test St', phone: '555-0100', email: '' },
    representative: {},
    organization: { name: 'Test Hospital', npi: '1234567890', tin: '12-3456789', phone: '555-0101', email: 'billing@example.test' },
    location: { name: 'Test Location', addressLine1: '2 Care Way', city: 'Huntsville', state: 'AL', postalCode: '35801' },
    appointmentType: 'CT Neck', primaryService: 'CT Neck without contrast', diagnoses: [],
    services: [{ cptCode: '70490', description: 'CT Neck without contrast', modifiers: '', grossCharge: 2119.50 }],
    separateServices: '', notes: '', total: 2119.50,
    ...overrides,
  };
}

function pages(pdf) {
  return [...pdf.toString().matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(([, stream]) =>
    [...stream.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)]
      .map(([, text]) => text.replace(/\\([\\()])/g, '$1')).join(' '));
}

test('generates a nonempty PDF estimate entirely in memory', async () => {
  const pdf = await createEstimatePdf(estimate());
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  assert.ok(pdf.length > 3000);
});


test('places disclaimer and request instructions immediately before the separate service list', async () => {
  const pdf = await createEstimatePdf(estimate({
    separateServices: 'Pre-procedure blood work\r\n\r\nPost-discharge therapy',
    separateServicesInstructions: 'Call the laboratory at 555-0110 and therapy at 555-0120 to request estimates.',
  }));
  const text = pages(pdf).join(' ');
  assert.match(text, /Separate good faith estimates will be issued to uninsured or self-pay individuals when the listed items or services are scheduled or upon request/);
  assert.match(text, /Diagnosis codes, service codes, expected charges, and provider or facility identifiers do not need to appear in this list/);
  assert.match(text, /That information will be provided in the separate good faith estimates/);
  assert.match(text, /expected before or after the period of care for the primary item or service/);
  assert.match(text, /How to obtain separate good faith estimates: Call the laboratory at 555-0110 and therapy at 555-0120 to request estimates. - Pre-procedure blood work - Post-discharge therapy/);
  assert.match(text, /TOTAL EXPECTED CHARGES: \$2,119.50/);
});

test('keeps the disclaimer and start of the list together across charge-table page boundaries', async () => {
  for (const count of [1, 10, 25, 50, 100]) {
    const pdf = await createEstimatePdf(estimate({
      services: Array.from({ length: count }, () => estimate().services[0]),
      separateServices: 'Post-discharge therapy',
    }));
    const page = pages(pdf).find((text) => text.includes('- Post-discharge therapy'));
    assert.ok(page.includes('ITEMS OR SERVICES REQUIRING SEPARATE SCHEDULING'));
    assert.match(page, /Separate good faith estimates will be issued/);
    assert.match(page, /Test Hospital at 555-0101 or billing@example.test/);
  }
});

test('supports older callers and empty separate service lists using organization contact instructions', async () => {
  const text = pages(await createEstimatePdf(estimate())).join(' ');
  assert.match(text, /Contact the scheduling or billing office for Test Hospital at 555-0101 or billing@example.test/);
  assert.match(text, /None identified based on the information known/);
  const locationText = pages(await createEstimatePdf(estimate({
    location: { ...estimate().location, phone: '555-0199' },
  }))).join(' ');
  assert.match(locationText, /Test Hospital at 555-0199 or billing@example.test/);
});
