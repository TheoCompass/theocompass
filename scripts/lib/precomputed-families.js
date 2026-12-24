'use strict';
function parseMembers(val) {
  if (val === undefined || val === null) return null;
  let s = String(val).trim().toLowerCase().replace(/,/g, '');
  if (['', 'unknown', 'n/a', 'none', '-', '?'].includes(s)) return null;
  s = s.replace(/\(.*?\)/g, '').trim().replace(/~/g, '').replace(/\+/g, '').replace(/[\u2013\u2014]/g, '-').trim();
  const m = s.match(/^([0-9]*\.?[0-9]+)(?:\s*-\s*([0-9]*\.?[0-9]+))?\s*(thousand|million|billion|k|m|b)?$/);
  if (!m) return null;
  const mult = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, b: 1e9 }[m[3]] || 1;
  const low = parseFloat(m[1]);
  if (m[2]) return ((low + parseFloat(m[2])) / 2) * mult;
  return low * mult;
}
function buildFamilyProfiles(profiles, rawFamilies) {
  const families = {};
  const familyMetaMap = {};
  if (rawFamilies) {
    rawFamilies.forEach(row => {
      if (row.Family_Name) {
        familyMetaMap[row.Family_Name.trim()] = {
          founded: row.Founded_Century,
          region: row.Region_Origin,
          members: parseMembers(row.Est_Members_Global),
          description: row.Description
        };
      }
    });
  }
  for (const [denomId, obj] of Object.entries(profiles)) {
    const family = obj.denomination.family;
    if (!family || family === "Unknown") continue;
    if (!families[family]) {
      families[family] = {
        family,
        metadata: familyMetaMap[family] || null,
        modes: {}
      };
    }
    for (const [mode, modeData] of Object.entries(obj.modes)) {
      if (!families[family].modes[mode]) {
        families[family].modes[mode] = { dimensions: {} };
      }
      for (const [dim, stats] of Object.entries(modeData.dimensionStats)) {
        if (!families[family].modes[mode].dimensions[dim]) {
          families[family].modes[mode].dimensions[dim] = [];
        }
        if (stats && stats.avg !== null) {
          families[family].modes[mode].dimensions[dim].push(stats.avg);
        }
      }
    }
  }
  const result = {};
  for (const [family, data] of Object.entries(families)) {
    result[family] = {
      family: data.family,
      metadata: data.metadata,
      coordinates: {}
    };
    for (const [mode, modeData] of Object.entries(data.modes)) {
      result[family].coordinates[mode] = {};
      for (const [dim, values] of Object.entries(modeData.dimensions)) {
        if (values.length > 0) {
          result[family].coordinates[mode][dim] = {
            min: Number(Math.min(...values).toFixed(1)),
            max: Number(Math.max(...values).toFixed(1)),
            avg: Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1))
          };
        } else {
          result[family].coordinates[mode][dim] = { min: 50, max: 50, avg: 50 }; // Fallback
        }
      }
    }
  }
  return result;
}
module.exports = { parseMembers, buildFamilyProfiles };
