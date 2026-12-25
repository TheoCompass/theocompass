'use strict';
const core = require('./data-eval-core.js');
const diff = require('./data-eval-diff.js');
const factorial = require('./data-eval-factorial.js');
const matrix = require('./data-eval-matrix.js');

module.exports = {
  DATA_FILES: core.DATA_FILES,
  MODE_COLUMNS: core.MODE_COLUMNS,
  DIM_COLUMNS: core.DIM_COLUMNS,
  readSnapshotData: core.readSnapshotData,
  snapshotFromFiles: core.snapshotFromFiles,
  qidsForMode: core.qidsForMode,
  cellCategory: core.cellCategory,
  applyBlankPolicyToTsv: core.applyBlankPolicyToTsv,
  mixParameterFiles: core.mixParameterFiles,
  computeRawStats: core.computeRawStats,
  diffSnapshots: diff.diffSnapshots,
  compareAnswerIds: diff.compareAnswerIds,
  factorCombinations: factorial.factorCombinations,
  twoFactorEffects: factorial.twoFactorEffects,
  multiFactorEffects: factorial.multiFactorEffects,
  parseMatrixCsv: matrix.parseMatrixCsv,
  matrixSummary: matrix.matrixSummary,
  compareMatrices: matrix.compareMatrices,
  compareQuestionMeans: matrix.compareQuestionMeans,
  extractProfileMaps: matrix.extractProfileMaps,
  compareProfiles: matrix.compareProfiles,
  familyMetrics: matrix.familyMetrics,
  summarizeValues: matrix.summarizeValues,
  mean: matrix.mean,
  pearson: matrix.pearson,
  round: matrix.round,
};
