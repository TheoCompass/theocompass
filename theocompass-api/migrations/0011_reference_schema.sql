-- 0011_reference_schema.sql
--
-- Moves ownership of the ten reference tables from generate_sql_seed.py to the
-- migration directory (INVARIANTS.md:8, README.md:118). Before this, a blank
-- database had no reference schema at all until a seed ran: `migrations apply`
-- produced only 0010's bootstrap trio, so "the migrations are the schema" was
-- false for the tables every page reads.
--
-- Every statement is IF NOT EXISTS: production already has these tables (created
-- by an earlier seed), and 0010 created answer_options and a three-column
-- denomination_selected_options on blank databases. On those the statements are
-- no-ops; on a blank database they are the only thing that creates the schema.
--
-- generate_sql_seed.py now only DELETEs and INSERTs rows; it emits no DDL. The
-- column lists below must stay in lockstep with the INSERT statements there —
-- test/schema.spec.ts asserts the columns, not the seeder's strings.

CREATE TABLE IF NOT EXISTS denominations (id TEXT PRIMARY KEY, name TEXT, family TEXT, founded_year TEXT, region_origin TEXT, description TEXT, is_active INTEGER DEFAULT 1, est_members_global REAL);

CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    category_code TEXT,
    priority_score REAL,
    full_text TEXT,
    include_quick INTEGER,
    display_order_quick REAL,
    include_standard INTEGER,
    display_order_standard REAL,
    include_deep INTEGER,
    display_order_deep REAL
);

CREATE TABLE IF NOT EXISTS answer_options (id TEXT PRIMARY KEY, question_id TEXT, answer_text TEXT, theological_label TEXT, description TEXT);

CREATE TABLE IF NOT EXISTS denomination_answers (denomination_id TEXT, question_id TEXT, certainty REAL, tolerance REAL, PRIMARY KEY (denomination_id, question_id));

CREATE TABLE IF NOT EXISTS denomination_selected_options (denomination_id TEXT, question_id TEXT, answer_text TEXT, answer_option_id TEXT, answer_option_ids TEXT);

CREATE INDEX IF NOT EXISTS idx_dso_option ON denomination_selected_options(answer_option_id);

CREATE TABLE IF NOT EXISTS denomination_compass_coordinates (denomination_id TEXT, mode TEXT, family TEXT, tolerance_score REAL, certainty_score REAL, theol_cons_lib_avg REAL, social_cons_lib_avg REAL, counter_pro_modern_avg REAL, super_nat_avg REAL, cult_sep_eng_avg REAL, cleric_egal_avg REAL, div_hum_agency_avg REAL, commun_indiv_avg REAL, liturg_spont_avg REAL, sacram_funct_avg REAL, literal_crit_avg REAL, intellect_exper_avg REAL, PRIMARY KEY (denomination_id, mode));

CREATE TABLE IF NOT EXISTS hidden_dimensions (question_id TEXT PRIMARY KEY, theol_cons_lib REAL, social_cons_lib REAL, counter_pro_modern REAL, super_nat REAL, cult_sep_eng REAL, cleric_egal REAL, div_hum_agency REAL, commun_indiv REAL, liturg_spont REAL, sacram_funct REAL, literal_crit REAL, intellect_exper REAL);

CREATE TABLE IF NOT EXISTS answer_scoring (answer_id TEXT PRIMARY KEY, theol_cons_lib REAL, social_cons_lib REAL, counter_pro_modern REAL, super_nat REAL, cult_sep_eng REAL, cleric_egal REAL, div_hum_agency REAL, commun_indiv REAL, liturg_spont REAL, sacram_funct REAL, literal_crit REAL, intellect_exper REAL);

CREATE TABLE IF NOT EXISTS denomination_families (
    family_name TEXT PRIMARY KEY,
    century TEXT,
    region_origin TEXT,
    approx_members TEXT,
    description TEXT
);

CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT);
