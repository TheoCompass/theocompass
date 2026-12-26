-- 0018: Vineyard Movement joins Pentecostalism & Charismatic Churches (FAM_125),
-- Calvary Chapel keeps its family with an accurate description, and both carry
-- a sourced family rationale (source_refs.description) shown on the record page.

UPDATE denominations
SET family = 'Pentecostalism & Charismatic Churches'
WHERE id = 'DENOM_169';

UPDATE denomination_compass_coordinates
SET family = 'Pentecostalism & Charismatic Churches'
WHERE denomination_id = 'DENOM_169';

UPDATE denominations
SET description = 'An evangelical fellowship that grew from the 1960s Jesus Movement under Chuck Smith, known for verse-by-verse Bible teaching and a senior pastor leading alongside a board of elders.'
WHERE id = 'DENOM_170';

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT
  'denominations',
  'DENOM_169',
  'family',
  'Wikipedia, "Vineyard Movement"',
  'Neo-charismatic Third Wave movement rooted in the charismatic renewal and historic evangelicalism, placed with the charismatic churches.',
  'https://en.wikipedia.org/wiki/Vineyard_Movement',
  '2026-12-26',
  0,
  'secondary'
WHERE NOT EXISTS (
  SELECT 1 FROM source_refs
  WHERE table_name = 'denominations' AND row_id = 'DENOM_169' AND field_name = 'family'
    AND citation_text = 'Wikipedia, "Vineyard Movement"'
);

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT
  'denominations',
  'DENOM_170',
  'family',
  'Wikipedia, "Calvary Chapel Association"',
  'Independent evangelical fellowship from the Jesus Movement that separated from Pentecostalism and does not practise Pentecostal worship.',
  'https://en.wikipedia.org/wiki/Calvary_Chapel_Association',
  '2026-12-26',
  0,
  'secondary'
WHERE NOT EXISTS (
  SELECT 1 FROM source_refs
  WHERE table_name = 'denominations' AND row_id = 'DENOM_170' AND field_name = 'family'
    AND citation_text = 'Wikipedia, "Calvary Chapel Association"'
);
