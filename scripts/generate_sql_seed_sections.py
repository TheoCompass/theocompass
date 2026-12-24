"""SQL statement builders for generate_sql_seed.py.

Kept apart from the CLI/validation gate in generate_sql_seed.py so each file
stays reviewable. `build_statements(ctx)` receives the loaded helpers and
returns the statement list in the exact order the seed writer emits it.
"""
import pandas as pd
def build_statements(ctx):
    files = ctx['files']
    clean_str = ctx['clean_str']
    clean_num = ctx['clean_num']
    parse_members = ctx['parse_members']
    parse_cert = ctx['parse_cert']
    axis_columns = ctx['axis_columns']
    sql_statements = []
    print("Generating Schema Creation Statements...")
    sql_statements.append("-- ==========================================")
    sql_statements.append("-- RESET AND INSERT ROWS (schema lives in migrations/)")
    sql_statements.append("-- ==========================================")
    sql_statements.append("-- 1. Clear reference rows (schema lives in migrations/)")
    for table in (
        "denomination_selected_options",
        "denomination_answers",
        "denomination_compass_coordinates",
        "answer_scoring",
        "hidden_dimensions",
        "answer_options",
        "questions",
        "denominations",
        "denomination_families",
        "app_meta",
    ):
        sql_statements.append(f"DELETE FROM {table};")
    sql_statements.append(
        f"INSERT OR REPLACE INTO app_meta (key, value) VALUES ('dataset_version', {clean_str(ctx['dataset_version'])});"
    )
    print("Processing Denominations...")
    df_denoms = pd.read_csv(files['doctrines'], sep='\t')
    sql_statements.append("-- ==========================================")
    sql_statements.append("-- TABLE: denominations")
    sql_statements.append("-- ==========================================")
    for _, row in df_denoms.iterrows():
        d_id = clean_str(row['Denomination_ID'])
        name = clean_str(row['Denomination_Name'])
        family = clean_str(row.get('Denomination_Family'))
        year = clean_str(row.get('Founded_Year'))
        region = clean_str(row.get('Region_Origin'))
        desc = clean_str(row.get('Description'))
        active_raw = str(row.get('Is_Active', '')).strip().upper()
        is_active_sql = '1' if active_raw in ('TRUE', 'YES', '1') else '0'
        members_sql = parse_members(row.get('Est_Members_Global'))
        sql = f"INSERT OR REPLACE INTO denominations (id, name, family, founded_year, region_origin, description, is_active, est_members_global) VALUES ({d_id}, {name}, {family}, {year}, {region}, {desc}, {is_active_sql}, {members_sql});"
        sql_statements.append(sql)
    print("Processing Families...")
    df_families = pd.read_csv(files['families'])
    sql_statements.append("-- TABLE denomination_families")
    for _, row in df_families.iterrows():
        name = clean_str(row['Family_Name'])
        century = clean_str(row.get('Founded_Century'))
        region = clean_str(row.get('Region_Origin'))
        members = clean_str(row.get('Est_Members_Global'))
        desc = clean_str(row.get('Description'))
        sql = f"INSERT OR REPLACE INTO denomination_families (family_name, century, region_origin, approx_members, description) VALUES ({name}, {century}, {region}, {members}, {desc});"
        sql_statements.append(sql)
    print("Processing Questions and Quiz Sequence...")
    df_q = pd.read_csv(files['questions'])
    df_seq = pd.read_csv(files['sequence'])
    df_merged_q = pd.merge(df_q, df_seq, on='Question_ID', how='left')
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLE: questions (with sequence)")
    sql_statements.append("-- ==========================================")
    for _, row in df_merged_q.iterrows():
        q_id = clean_str(row['Question_ID'])
        cat = clean_str(row['Category_Code_x'])
        score = clean_num(row['Priority_Score_x'])
        text_col = 'Full_Question_x' if 'Full_Question_x' in row else 'Full_Question'
        text = clean_str(row[text_col])
        val_quick = str(row.get('Include_Quick')).strip().upper()
        inc_quick = 1 if val_quick == 'TRUE' else 0
        ord_quick = clean_num(row.get('Display_Order_Quick'))
        val_std = str(row.get('Include_Standard')).strip().upper()
        inc_std = 1 if val_std == 'TRUE' else 0
        ord_std = clean_num(row.get('Display_Order_Standard'))
        val_deep = str(row.get('Include_Deep')).strip().upper()
        inc_deep = 1 if val_deep == 'TRUE' else 0
        ord_deep = clean_num(row.get('Display_Order_Deep'))
        sql = f"""INSERT OR REPLACE INTO questions 
        (id, category_code, priority_score, full_text, include_quick, display_order_quick, include_standard, display_order_standard, include_deep, display_order_deep) 
        VALUES ({q_id}, {cat}, {score}, {text}, {inc_quick}, {ord_quick}, {inc_std}, {ord_std}, {inc_deep}, {ord_deep});"""
        sql_statements.append(sql.replace('\n', ' '))
    print("Processing Answer Options...")
    df_ans = pd.read_csv(files['answers'])
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLE: answer_options")
    sql_statements.append("-- ==========================================")
    for _, row in df_ans.iterrows():
        a_id = clean_str(row['Answer_ID'])
        q_id = clean_str(row['Question_ID'])
        ans_text = clean_str(row['Answer'])
        label = clean_str(row['Theological_Label'])
        desc = clean_str(row['Full_Description'])
        sql = f"INSERT OR REPLACE INTO answer_options (id, question_id, answer_text, theological_label, description) VALUES ({a_id}, {q_id}, {ans_text}, {label}, {desc});"
        sql_statements.append(sql)
    print("Processing Denomination Answers...")
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLES: denomination_answers & selected_options")
    sql_statements.append("-- ==========================================")
    q_ids = set()
    for col in df_denoms.columns:
        if col.endswith('_Answer'):
            q_ids.add(col.replace('_Answer', ''))
    cert_totals = {}
    cert_counts = {}
    for _, row in df_denoms.iterrows():
        d_id = clean_str(row['Denomination_ID'])
        for q_id in sorted(q_ids):
            ans_col = f"{q_id}_Answer"
            cert_col = f"{q_id}_Certainty"
            tol_col = f"{q_id}_Tolerance"
            raw_answer = ''
            if ans_col in row and not pd.isna(row[ans_col]):
                raw_answer = str(row[ans_col]).strip()
                if raw_answer == 'nan':
                    raw_answer = ''
            cert_text = '' if pd.isna(row.get(cert_col)) else str(row.get(cert_col)).strip()
            tol_text = '' if pd.isna(row.get(tol_col)) else str(row.get(tol_col)).strip()
            is_silence = raw_answer == '' and (cert_text != '' or tol_text != '')
            if raw_answer == '' and not is_silence:
                continue
            if is_silence and (cert_text, tol_text) not in (('Not Sure', 'Discerning'), ('Certain', 'Opposed')):
                print('WARNING: %s %s: blank answer carries %r / %r, not a canonical silence pair; skipped'
                      % (d_id, q_id, cert_text, tol_text))
                continue
            certainty = clean_str(row.get(cert_col))
            tolerance = clean_str(row.get(tol_col))
            sql_q_id = clean_str(q_id)
            cert_val = parse_cert(row.get(cert_col))
            if cert_val is not None:
                _dn = str(row['Denomination_ID']).strip()
                cert_totals[_dn] = cert_totals.get(_dn, 0) + cert_val
                cert_counts[_dn] = cert_counts.get(_dn, 0) + 1
            sql_ans = f"INSERT OR REPLACE INTO denomination_answers (denomination_id, question_id, certainty, tolerance) VALUES ({d_id}, {sql_q_id}, {certainty}, {tolerance});"
            sql_statements.append(sql_ans)
            if is_silence:
                continue
            splits = [s.strip() for s in raw_answer.split('|')]
            for split_ans in splits:
                clean_split = clean_str(split_ans)
                sql_split = f"INSERT OR REPLACE INTO denomination_selected_options (denomination_id, question_id, answer_text) VALUES ({d_id}, {sql_q_id}, {clean_split});"
                sql_statements.append(sql_split)
    sql_statements.append(ctx['backfill'])
    certainty_lookup = {}
    for _dn, _tot in cert_totals.items():
        _cnt = cert_counts.get(_dn, 0)
        if _cnt > 0:
            certainty_lookup[_dn] = round((_tot / _cnt) * (100.0 / 3.0), 1)
    print("Processing Scattermap Coordinates...")
    df_mode = pd.read_csv(files['mode_summary'])
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLE: denomination_compass_coordinates")
    sql_statements.append("-- ==========================================")
    family_lookup = dict(zip(
        df_denoms['Denomination_ID'].astype(str).str.strip(),
        df_denoms['Denomination_Family'].fillna('Unknown').astype(str).str.strip()
    ))
    mode_dims = axis_columns[files['mode_summary']]
    mode_columns = ', '.join(f'{db_col}_avg' for db_col in mode_dims.values())
    for _, row in df_mode.iterrows():
        d_id = clean_str(row['Denomination_ID'])
        mode = clean_str(row['Mode'])
        raw_denom_id = str(row['Denomination_ID']).strip()
        family = clean_str(family_lookup.get(raw_denom_id, 'Unknown'))
        tol_score = clean_num(row['ToleranceScore'])
        if 'CertaintyScore' in df_mode.columns:
            cert_score = clean_num(row['CertaintyScore'])
        else:
            cert_score = clean_num(certainty_lookup.get(raw_denom_id))
        dim_values = ', '.join(clean_num(row[csv_col]) for csv_col in mode_dims)
        sql = (
            f"INSERT OR REPLACE INTO denomination_compass_coordinates "
            f"(denomination_id, mode, family, tolerance_score, certainty_score, {mode_columns}) "
            f"VALUES ({d_id}, {mode}, {family}, {tol_score}, {cert_score}, {dim_values});"
        )
        sql_statements.append(sql)
    print("Processing Hidden Dimensions...")
    df_dims = pd.read_csv(files['hidden_dims'])
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLE: hidden_dimensions")
    sql_statements.append("-- ==========================================")
    dim_cols = axis_columns[files['hidden_dims']]
    for _, row in df_dims.iterrows():
        q_id = clean_str(row['Question_ID'])
        cols = ['question_id']
        vals = [q_id]
        for csv_col, db_col in dim_cols.items():
            if csv_col in row and not pd.isna(row[csv_col]):
                cols.append(db_col)
                vals.append(clean_num(row[csv_col]))
        sql = f"INSERT OR REPLACE INTO hidden_dimensions ({', '.join(cols)}) VALUES ({', '.join(vals)});"
        sql_statements.append(sql)
    print("Processing Answer Scoring Matrix...")
    df_scores = pd.read_csv(files['answers'])
    sql_statements.append("\n-- ==========================================")
    sql_statements.append("-- TABLE: answer_scoring")
    sql_statements.append("-- ==========================================")
    score_cols = axis_columns[files['answers']]
    for _, row in df_scores.iterrows():
        a_id = clean_str(row['Answer_ID'])
        cols = ['answer_id']
        vals = [a_id]
        for csv_col, db_col in score_cols.items():
            if csv_col in row and not pd.isna(row[csv_col]) and str(row[csv_col]).strip() != 'N/A':
                cols.append(db_col)
                vals.append(clean_num(row[csv_col]))
        sql = f"INSERT OR REPLACE INTO answer_scoring ({', '.join(cols)}) VALUES ({', '.join(vals)});"
        sql_statements.append(sql)
    return sql_statements
