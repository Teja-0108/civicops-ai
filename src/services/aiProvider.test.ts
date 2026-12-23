import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_DEMO_REPORTS } from '../data/demoReports';
import { IssueCategory } from '../types/civic';
import type { AIAnalysisResult } from '../types/civic';
import { demoAIProvider } from './aiAnalysisService';
import type { AIAnalysisInput, CivicAIProvider } from './aiAnalysisService';
import {
  AIProviderContractError,
  createAIPreviewProvider,
  createDemoPreviewProvider,
} from './aiProvider';

const inputs: AIAnalysisInput[] = [
  {
    fileName: 'pothole_main_street.jpg',
    locationText: 'Cedar Avenue near the library',
    descriptionText: 'Large pothole in the right lane, dangerous for cyclists',
    existingReports: INITIAL_DEMO_REPORTS,
  },
  {
    fileName: 'uploaded_issue.jpg',
    categoryHint: IssueCategory.WasteManagement,
    existingReports: INITIAL_DEMO_REPORTS,
  },
  {
    fileName: 'trash.png',
    existingReports: [],
  },
  {
    fileName: '',
    locationText: '',
    descriptionText: '',
    existingReports: INITIAL_DEMO_REPORTS,
  },
];

test('output parity: adapter resolves to the same result as demoAIProvider for each input', async () => {
  const provider = createDemoPreviewProvider();
  for (const input of inputs) {
    const expected = demoAIProvider.analyzeSubmission(input);
    const actual = await provider.analyzeSubmission(input);
    assert.deepEqual(actual, expected);
  }
});

test('asynchronous contract: analyzeSubmission returns a Promise resolving to a demo AIAnalysisResult', async () => {
  const provider = createDemoPreviewProvider();
  const pending = provider.analyzeSubmission(inputs[0]);
  assert.ok(pending instanceof Promise);
  const result: AIAnalysisResult = await pending;
  assert.equal(result.isDemoData, true);
  assert.equal(typeof result.generatedSummary, 'string');
  assert.ok(result.generatedSummary.length > 0);
  assert.equal(provider.mode, 'demo');
});

test('input immutability: analysis does not mutate the input or the shared existingReports fixture', async () => {
  const provider = createDemoPreviewProvider();
  for (const input of inputs) {
    const before = structuredClone(input);
    await provider.analyzeSubmission(input);
    assert.deepEqual(input, before);
  }
  const fixtureBefore = structuredClone(INITIAL_DEMO_REPORTS);
  await provider.analyzeSubmission({ fileName: 'x.jpg', existingReports: INITIAL_DEMO_REPORTS });
  assert.deepEqual(INITIAL_DEMO_REPORTS, fixtureBefore);
});

test('factory default: createAIPreviewProvider() selects demo mode and matches the adapter output', async () => {
  const provider = createAIPreviewProvider();
  assert.equal(provider.mode, 'demo');
  assert.equal(createAIPreviewProvider('demo').mode, 'demo');
  for (const input of inputs) {
    const fromFactory = await provider.analyzeSubmission(input);
    const fromAdapter = await createDemoPreviewProvider().analyzeSubmission(input);
    assert.deepEqual(fromFactory, fromAdapter);
  }
});

test('error propagation: a throwing base rejects with the same error and returns no value', async () => {
  const boom = new Error('base failure');
  const failingBase: Pick<CivicAIProvider, 'analyzeSubmission'> = {
    analyzeSubmission: () => {
      throw boom;
    },
  };
  const provider = createDemoPreviewProvider(failingBase);
  await assert.rejects(provider.analyzeSubmission(inputs[0]), (err: unknown) => err === boom);
});

test('provenance guard: a base result with isDemoData false is rejected and no value is returned', async () => {
  const nonDemoResult = {
    ...demoAIProvider.analyzeSubmission(inputs[0]),
    isDemoData: false,
  } as unknown as AIAnalysisResult;
  const nonDemoBase: Pick<CivicAIProvider, 'analyzeSubmission'> = {
    analyzeSubmission: () => nonDemoResult,
  };
  const provider = createDemoPreviewProvider(nonDemoBase);
  await assert.rejects(provider.analyzeSubmission(inputs[0]), AIProviderContractError);
});