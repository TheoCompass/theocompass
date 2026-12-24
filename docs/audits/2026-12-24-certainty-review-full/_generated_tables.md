# Certainty-review full quick-mode run — generated tables

Coverage: 230 denominations, 6900 evidence items, 6876 certainty-reviewable answered items, 24 silences excluded from certainty only. Double-rated denominations: DENOM_004, DENOM_009, DENOM_010, DENOM_019, DENOM_020, DENOM_021, DENOM_051, DENOM_053, DENOM_061, DENOM_072, DENOM_077, DENOM_088, DENOM_091, DENOM_093, DENOM_115, DENOM_117, DENOM_120, DENOM_140, DENOM_147, DENOM_148, DENOM_164, DENOM_165, DENOM_173, DENOM_186, DENOM_188, DENOM_197, DENOM_207, DENOM_215, DENOM_226, DENOM_229.

## Reliability on the double-rated subset

| Judgement | n | Exact % | Within 1 % | Quadratic weighted κ | Spearman ρ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Evidence grade (0–4, r1 vs r2) | 900 | 75.10 | 100.00 | 0.86 | 0.83 |
| Certainty (0–3, r1 vs r2) | 899 | 72.20 | 99.80 | 0.77 | 0.76 |

## Distributions (r1)

| Scale | Distribution | Mean |
| --- | --- | ---: |
| Evidence grade (all 6900) | {0: 30, 1: 1077, 2: 3059, 3: 1627, 4: 1107} | 2.39 |
| Evidence grade (answered 6876) | 6876 items — see associations below | 2.40 |
| Old certainty (answered 6876) | {'Pretty Sure': 4016, 'Leaning': 982, 'Certain': 1729, 'Not Sure': 149} | 2.06 |
| Proposed certainty (answered 6876) | {'Pretty Sure': 3559, 'Certain': 2294, 'Leaning': 955, 'Not Sure': 68} | 2.17 |

## Old vs proposed certainty (answered rows)

| Metric | Value |
| --- | ---: |
| Exact agreement | 57.10% |
| Within 1 label | 97.20% |
| Quadratic weighted κ | 0.47 |
| Spearman ρ | 0.48 |
| Same / up / down | 3929 / 1818 / 1129 |


Transition matrix (rows old, columns proposed):

| Old \ Proposed | Not Sure | Leaning | Pretty Sure | Certain |
| --- | ---: | ---: | ---: | ---: |
| Not Sure | 17 | 72 | 60 | 0 |
| Leaning | 23 | 326 | 564 | 69 |
| Pretty Sure | 26 | 523 | 2414 | 1053 |
| Certain | 2 | 34 | 521 | 1172 |

## Evidence ↔ certainty (answered rows)

- Spearman ρ(evidence grade, old certainty) = 0.56
- Spearman ρ(evidence grade, proposed certainty) = 0.62


| Certainty label | Mean evidence grade (old label) | Mean evidence grade (proposed label) |
| --- | ---: | ---: |

| Not Sure | 1.41 | 0.94 |
| Leaning | 1.78 | 1.48 |
| Pretty Sure | 2.19 | 2.19 |
| Certain | 3.31 | 3.14 |

## Quality lists

- **Old Pretty Sure/Certain with evidence 0–1:** 637
- **Proposed Pretty Sure/Certain with evidence 0–1:** 537
- **Old Not Sure/Leaning with evidence 3–4:** 127
- **Proposed Not Sure/Leaning with evidence 3–4:** 16
- **Old Certain with evidence <4:** 878

## Per-denomination summary

| Denom | Name | Ans | Sil | Ev mean | Old cert mean | New cert mean | Δ | Old Certain% | New Certain% | Double |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |

| DENOM_001 | The Apostolic Church (Early Church) | 30 | 0 | 2.50 | 1.83 | 1.90 | 0.07 | 0.00 | 6.70 |  |
| DENOM_002 | Pauline Communities (Gentile Christianity) | 30 | 0 | 2.30 | 1.13 | 1.57 | 0.43 | 3.30 | 3.30 |  |
| DENOM_003 | Johannine Community | 30 | 0 | 2.10 | 1.10 | 1.30 | 0.20 | 3.30 | 0.00 |  |
| DENOM_004 | Nazarenes | 30 | 0 | 1.47 | 0.80 | 1.13 | 0.33 | 0.00 | 0.00 | yes |
| DENOM_005 | Ebionites | 30 | 0 | 1.70 | 0.80 | 1.27 | 0.47 | 0.00 | 0.00 |  |
| DENOM_006 | Elchasaites | 28 | 2 | 1.93 | 1.14 | 1.82 | 0.68 | 0.00 | 14.30 |  |
| DENOM_007 | Ante-Nicene Church | 30 | 0 | 2.47 | 1.43 | 2.07 | 0.63 | 13.30 | 20.00 |  |
| DENOM_008 | Simonians | 29 | 1 | 1.83 | 0.97 | 1.45 | 0.48 | 0.00 | 10.30 |  |
| DENOM_009 | Cerinthians | 30 | 0 | 1.53 | 0.80 | 1.20 | 0.40 | 6.70 | 0.00 | yes |
| DENOM_010 | Nicolaitans | 29 | 1 | 1.40 | 0.00 | 1.03 | 1.03 | 0.00 | 0.00 | yes |
| DENOM_011 | Basilideans | 30 | 0 | 1.87 | 1.50 | 1.57 | 0.07 | 0.00 | 6.70 |  |
| DENOM_012 | Valentinians | 30 | 0 | 2.37 | 1.73 | 1.77 | 0.03 | 0.00 | 0.00 |  |
| DENOM_013 | Marcionites | 30 | 0 | 2.27 | 1.90 | 1.87 | -0.03 | 3.30 | 6.70 |  |
| DENOM_014 | Sethians | 30 | 0 | 2.57 | 1.83 | 1.80 | -0.03 | 0.00 | 0.00 |  |
| DENOM_015 | Carpocratians | 30 | 0 | 2.53 | 1.30 | 1.57 | 0.27 | 6.70 | 3.30 |  |
| DENOM_016 | Encratites | 30 | 0 | 1.57 | 1.23 | 1.47 | 0.23 | 3.30 | 3.30 |  |
| DENOM_017 | Montanists (New Prophecy) | 30 | 0 | 2.07 | 1.43 | 1.97 | 0.53 | 13.30 | 13.30 |  |
| DENOM_018 | Quartodecimans | 30 | 0 | 1.60 | 1.30 | 1.73 | 0.43 | 0.00 | 0.00 |  |
| DENOM_019 | Alogi | 30 | 0 | 1.20 | 1.13 | 1.57 | 0.43 | 0.00 | 0.00 | yes |
| DENOM_020 | Theodotians (Dynamic Monarchians) | 30 | 0 | 1.50 | 0.87 | 1.70 | 0.83 | 3.30 | 3.30 | yes |
| DENOM_021 | Sabellians (Modalists) | 30 | 0 | 1.77 | 0.63 | 1.83 | 1.20 | 3.30 | 3.30 | yes |
| DENOM_022 | Novatianists | 30 | 0 | 1.83 | 0.70 | 1.97 | 1.27 | 0.00 | 3.30 |  |
| DENOM_023 | Paulianists (Samosatenes) | 30 | 0 | 1.53 | 0.97 | 1.83 | 0.87 | 0.00 | 3.30 |  |
| DENOM_024 | Manichaeans | 29 | 1 | 2.47 | 1.55 | 2.14 | 0.59 | 0.00 | 24.10 |  |
| DENOM_025 | Melitians | 30 | 0 | 1.77 | 1.20 | 1.77 | 0.57 | 0.00 | 6.70 |  |
| DENOM_026 | Donatists | 30 | 0 | 1.97 | 1.37 | 1.90 | 0.53 | 3.30 | 10.00 |  |
| DENOM_027 | Arians | 30 | 0 | 1.53 | 1.23 | 1.70 | 0.47 | 3.30 | 3.30 |  |
| DENOM_028 | Borborites | 30 | 0 | 1.80 | 1.37 | 1.70 | 0.33 | 3.30 | 0.00 |  |
| DENOM_029 | Audians | 30 | 0 | 1.70 | 1.27 | 2.33 | 1.07 | 0.00 | 40.00 |  |
| DENOM_030 | Messalians (Euchites) | 30 | 0 | 1.83 | 1.40 | 2.10 | 0.70 | 3.30 | 26.70 |  |
| DENOM_031 | Imperial Nicene Church | 30 | 0 | 2.00 | 1.53 | 2.33 | 0.80 | 13.30 | 40.00 |  |
| DENOM_032 | Roman Catholic Church (Latin Rite) | 30 | 0 | 3.50 | 2.90 | 2.83 | -0.07 | 90.00 | 83.30 |  |
| DENOM_033 | Maronite Church | 30 | 0 | 2.37 | 2.17 | 2.77 | 0.60 | 16.70 | 76.70 |  |
| DENOM_034 | Syro-Malabar Church | 30 | 0 | 3.60 | 2.87 | 2.77 | -0.10 | 86.70 | 80.00 |  |
| DENOM_035 | Ukrainian Greek Catholic Church | 30 | 0 | 3.40 | 2.80 | 2.70 | -0.10 | 80.00 | 76.70 |  |
| DENOM_036 | Chaldean Catholic Church | 30 | 0 | 3.20 | 2.83 | 2.60 | -0.23 | 83.30 | 66.70 |  |
| DENOM_037 | Melkite Greek Catholic Church | 30 | 0 | 3.47 | 2.73 | 2.73 | 0.00 | 76.70 | 76.70 |  |
| DENOM_038 | Benedictines (Order) | 30 | 0 | 3.40 | 2.80 | 2.70 | -0.10 | 80.00 | 70.00 |  |
| DENOM_039 | Carthusians (Order) | 30 | 0 | 3.43 | 2.83 | 2.63 | -0.20 | 83.30 | 66.70 |  |
| DENOM_040 | Cistercians / Trappists (Order) | 30 | 0 | 3.40 | 2.77 | 2.80 | 0.03 | 76.70 | 80.00 |  |
| DENOM_041 | Franciscans (Order) | 30 | 0 | 3.50 | 2.90 | 2.83 | -0.07 | 90.00 | 83.30 |  |
| DENOM_042 | Dominicans (Order) | 30 | 0 | 3.47 | 2.97 | 2.70 | -0.27 | 96.70 | 73.30 |  |
| DENOM_043 | Jesuits (Order) | 30 | 0 | 3.47 | 2.73 | 2.77 | 0.03 | 80.00 | 80.00 |  |
| DENOM_044 | Cathars (Albigensians) | 29 | 1 | 2.27 | 2.41 | 1.86 | -0.55 | 48.30 | 17.20 |  |
| DENOM_045 | Knights Templar | 30 | 0 | 2.30 | 2.13 | 2.20 | 0.07 | 16.70 | 23.30 |  |
| DENOM_046 | Jansenists | 30 | 0 | 2.10 | 2.03 | 2.63 | 0.60 | 10.00 | 66.70 |  |
| DENOM_047 | Old Catholic Church (Union of Utrecht) | 30 | 0 | 2.93 | 2.17 | 2.47 | 0.30 | 26.70 | 50.00 |  |
| DENOM_048 | Polish National Catholic Church | 30 | 0 | 3.23 | 2.47 | 2.77 | 0.30 | 53.30 | 76.70 |  |
| DENOM_049 | Liberal Catholic Church | 30 | 0 | 3.13 | 2.43 | 2.47 | 0.03 | 53.30 | 46.70 |  |
| DENOM_050 | Philippine Independent Church (Iglesia Filipina Independiente) | 30 | 0 | 2.83 | 2.47 | 2.27 | -0.20 | 50.00 | 33.30 |  |
| DENOM_051 | Brazilian Catholic Apostolic Church (ICAB) | 30 | 0 | 2.17 | 2.37 | 2.13 | -0.23 | 40.00 | 20.00 | yes |
| DENOM_052 | Society of Saint Pius X (SSPX) | 30 | 0 | 3.13 | 2.37 | 2.83 | 0.47 | 43.30 | 86.70 |  |
| DENOM_053 | Sedevacantists | 30 | 0 | 2.43 | 2.90 | 1.97 | -0.93 | 96.70 | 10.00 | yes |
| DENOM_054 | Palmarian Catholic Church | 30 | 0 | 2.97 | 2.80 | 2.57 | -0.23 | 80.00 | 60.00 |  |
| DENOM_055 | Chinese Catholic Patriotic Association | 30 | 0 | 1.87 | 1.93 | 1.90 | -0.03 | 0.00 | 10.00 |  |
| DENOM_056 | Catholic Charismatic Renewal | 30 | 0 | 2.17 | 1.97 | 2.60 | 0.63 | 0.00 | 60.00 |  |
| DENOM_057 | Opus Dei | 30 | 0 | 3.47 | 2.93 | 2.70 | -0.23 | 93.30 | 80.00 |  |
| DENOM_058 | Neocatechumenal Way | 30 | 0 | 3.40 | 2.93 | 2.57 | -0.37 | 93.30 | 60.00 |  |
| DENOM_059 | Army of Mary | 30 | 0 | 1.63 | 1.80 | 1.87 | 0.07 | 0.00 | 20.00 |  |
| DENOM_060 | Liberation Theology | 30 | 0 | 2.17 | 1.53 | 1.70 | 0.17 | 6.70 | 3.30 |  |
| DENOM_061 | Folk Catholicism | 30 | 0 | 2.07 | 2.00 | 2.17 | 0.17 | 0.00 | 20.00 | yes |
| DENOM_062 | Assyrian Church of the East | 30 | 0 | 2.60 | 2.20 | 2.47 | 0.27 | 40.00 | 46.70 |  |
| DENOM_063 | Armenian Apostolic Church | 30 | 0 | 2.43 | 2.23 | 1.83 | -0.40 | 40.00 | 6.70 |  |
| DENOM_064 | Coptic Orthodox Church | 30 | 0 | 2.73 | 2.37 | 2.33 | -0.03 | 46.70 | 46.70 |  |
| DENOM_065 | Syriac Orthodox Church | 30 | 0 | 2.37 | 2.23 | 1.90 | -0.33 | 30.00 | 20.00 |  |
| DENOM_066 | Ethiopian Orthodox Tewahedo Church | 30 | 0 | 2.43 | 2.40 | 1.90 | -0.50 | 40.00 | 16.70 |  |
| DENOM_067 | Malankara Orthodox Syrian Church | 30 | 0 | 2.53 | 2.27 | 2.00 | -0.27 | 36.70 | 20.00 |  |
| DENOM_068 | Eastern Orthodox Church | 30 | 0 | 2.80 | 2.23 | 2.43 | 0.20 | 50.00 | 46.70 |  |
| DENOM_069 | Russian Old Believers | 30 | 0 | 2.23 | 2.00 | 2.20 | 0.20 | 0.00 | 26.70 |  |
| DENOM_070 | Lipovan Orthodox Old-Rite Church | 30 | 0 | 2.23 | 2.00 | 1.80 | -0.20 | 13.30 | 6.70 |  |
| DENOM_071 | True Orthodox (Old Calendarists) | 30 | 0 | 2.13 | 1.93 | 2.67 | 0.73 | 0.00 | 66.70 |  |
| DENOM_072 | Celtic Christianity (Historic) | 30 | 0 | 1.97 | 1.87 | 2.87 | 1.00 | 0.00 | 86.70 | yes |
| DENOM_073 | Paulicians | 30 | 0 | 2.13 | 1.90 | 1.83 | -0.07 | 16.70 | 3.30 |  |
| DENOM_074 | Bogomils | 30 | 0 | 2.97 | 2.33 | 2.20 | -0.13 | 40.00 | 26.70 |  |
| DENOM_075 | Iconoclast Church | 30 | 0 | 2.33 | 2.00 | 1.97 | -0.03 | 3.30 | 16.70 |  |
| DENOM_076 | Doukhobors | 30 | 0 | 2.70 | 1.87 | 2.50 | 0.63 | 16.70 | 53.30 |  |
| DENOM_077 | Molokans | 30 | 0 | 2.77 | 2.17 | 2.40 | 0.23 | 26.70 | 40.00 | yes |
| DENOM_078 | Subbotniks | 26 | 4 | 2.17 | 2.27 | 1.54 | -0.73 | 46.20 | 3.80 |  |
| DENOM_079 | Renovationist Church (Living Church) | 30 | 0 | 2.73 | 2.93 | 2.17 | -0.77 | 93.30 | 20.00 |  |
| DENOM_080 | Western Rite Orthodox Communities | 30 | 0 | 1.93 | 1.93 | 2.90 | 0.97 | 0.00 | 93.30 |  |
| DENOM_081 | Waldensians | 30 | 0 | 1.87 | 1.90 | 1.87 | -0.03 | 0.00 | 10.00 |  |
| DENOM_082 | Lollards | 30 | 0 | 1.93 | 1.97 | 2.40 | 0.43 | 0.00 | 43.30 |  |
| DENOM_083 | Petrobrusians | 30 | 0 | 2.00 | 1.83 | 2.10 | 0.27 | 0.00 | 23.30 |  |
| DENOM_084 | Arnoldists | 30 | 0 | 2.07 | 1.73 | 1.57 | -0.17 | 0.00 | 6.70 |  |
| DENOM_085 | Utraquists (Calixtines) | 30 | 0 | 1.57 | 1.93 | 2.13 | 0.20 | 0.00 | 23.30 |  |
| DENOM_086 | Taborites | 30 | 0 | 1.67 | 1.90 | 2.07 | 0.17 | 0.00 | 26.70 |  |
| DENOM_087 | Unitas Fratrum | 30 | 0 | 2.20 | 2.07 | 2.10 | 0.03 | 6.70 | 16.70 |  |
| DENOM_088 | Picards (Neo-Adamites) | 30 | 0 | 1.40 | 1.60 | 1.43 | -0.17 | 0.00 | 0.00 | yes |
| DENOM_089 | Apostolic Brethren (Apostolics) | 30 | 0 | 2.10 | 1.93 | 1.83 | -0.10 | 0.00 | 13.30 |  |
| DENOM_090 | Brethren of the Common Life | 30 | 0 | 1.90 | 1.93 | 2.33 | 0.40 | 0.00 | 36.70 |  |
| DENOM_091 | Friends of God (Gottesfreunde) | 30 | 0 | 1.80 | 2.00 | 1.73 | -0.27 | 0.00 | 10.00 | yes |
| DENOM_092 | Strigolniki | 30 | 0 | 1.77 | 1.63 | 1.93 | 0.30 | 0.00 | 13.30 |  |
| DENOM_093 | Judaizers (Zhidovstvuyushchiye) | 30 | 0 | 1.47 | 1.70 | 1.30 | -0.40 | 0.00 | 0.00 | yes |
| DENOM_094 | Free Spirit (Brethren of the Free Spirit) | 19 | 11 | 1.83 | 2.00 | 2.32 | 0.32 | 0.00 | 47.40 |  |
| DENOM_095 | Savonarolans (Piagnoni) | 30 | 0 | 2.00 | 1.97 | 1.73 | -0.23 | 0.00 | 6.70 |  |
| DENOM_096 | Lutheran State Churches | 30 | 0 | 2.20 | 2.40 | 2.10 | -0.30 | 40.00 | 20.00 |  |
| DENOM_097 | Gnesio-Lutherans | 30 | 0 | 2.87 | 2.77 | 2.47 | -0.30 | 76.70 | 53.30 |  |
| DENOM_098 | Philippists | 30 | 0 | 2.70 | 2.50 | 1.97 | -0.53 | 50.00 | 33.30 |  |
| DENOM_099 | Pietism | 30 | 0 | 2.20 | 2.00 | 1.90 | -0.10 | 0.00 | 16.70 |  |
| DENOM_100 | Laestadianism | 30 | 0 | 2.57 | 2.17 | 2.50 | 0.33 | 16.70 | 60.00 |  |
| DENOM_101 | Old Lutherans | 30 | 0 | 2.73 | 2.00 | 2.87 | 0.87 | 0.00 | 86.70 |  |
| DENOM_102 | Lutheran Church–Missouri Synod (LCMS) | 30 | 0 | 3.03 | 2.40 | 2.50 | 0.10 | 43.30 | 53.30 |  |
| DENOM_103 | Wisconsin Evangelical Lutheran Synod (WELS) | 30 | 0 | 3.17 | 2.23 | 2.80 | 0.57 | 23.30 | 80.00 |  |
| DENOM_104 | Confessing Church (Bekennende Kirche) | 30 | 0 | 1.97 | 2.00 | 1.83 | -0.17 | 6.70 | 3.30 |  |
| DENOM_105 | Evangelical Lutheran Church in America (ELCA) | 30 | 0 | 2.07 | 2.13 | 2.20 | 0.07 | 20.00 | 26.70 |  |
| DENOM_106 | Continental Reformed Churches | 30 | 0 | 2.40 | 2.00 | 2.57 | 0.57 | 0.00 | 56.70 |  |
| DENOM_107 | Church of Scotland | 30 | 0 | 2.47 | 2.10 | 2.43 | 0.33 | 30.00 | 46.70 |  |
| DENOM_108 | Huguenots | 30 | 0 | 2.63 | 2.00 | 2.37 | 0.37 | 0.00 | 40.00 |  |
| DENOM_109 | Remonstrants | 30 | 0 | 2.57 | 2.07 | 2.53 | 0.47 | 6.70 | 60.00 |  |
| DENOM_110 | Reformed Church in Hungary | 30 | 0 | 3.17 | 2.70 | 2.70 | 0.00 | 73.30 | 73.30 |  |
| DENOM_111 | Free Church of Scotland | 30 | 0 | 2.60 | 2.97 | 2.40 | -0.57 | 96.70 | 53.30 |  |
| DENOM_112 | Netherlands Reformed Congregations | 30 | 0 | 2.63 | 2.53 | 2.47 | -0.07 | 53.30 | 46.70 |  |
| DENOM_113 | Presbyterian Church (USA) | 30 | 0 | 2.57 | 1.80 | 2.20 | 0.40 | 13.30 | 20.00 |  |
| DENOM_114 | Presbyterian Church in America | 30 | 0 | 2.63 | 2.80 | 2.30 | -0.50 | 80.00 | 43.30 |  |
| DENOM_115 | Bible Presbyterian Church | 30 | 0 | 3.23 | 2.47 | 2.50 | 0.03 | 53.30 | 56.70 | yes |
| DENOM_116 | Puritans | 30 | 0 | 3.27 | 2.87 | 2.73 | -0.13 | 90.00 | 76.70 |  |
| DENOM_117 | Congregationalists | 30 | 0 | 2.80 | 2.57 | 2.40 | -0.17 | 56.70 | 43.30 | yes |
| DENOM_118 | Unitarianism | 30 | 0 | 1.93 | 2.07 | 2.07 | 0.00 | 10.00 | 16.70 |  |
| DENOM_119 | Universalist Church | 30 | 0 | 1.97 | 1.70 | 2.03 | 0.33 | 0.00 | 23.30 |  |
| DENOM_120 | Unitarian Universalism | 30 | 0 | 1.93 | 2.00 | 1.53 | -0.47 | 0.00 | 13.30 | yes |
| DENOM_121 | Church of England | 30 | 0 | 2.00 | 1.13 | 2.07 | 0.93 | 6.70 | 20.00 |  |
| DENOM_122 | Non-Jurors | 30 | 0 | 1.77 | 2.00 | 1.93 | -0.07 | 0.00 | 13.30 |  |
| DENOM_123 | Scottish Episcopal Church | 30 | 0 | 1.73 | 1.73 | 1.80 | 0.07 | 6.70 | 10.00 |  |
| DENOM_124 | Oxford Movement | 30 | 0 | 1.83 | 2.07 | 1.90 | -0.17 | 13.30 | 23.30 |  |
| DENOM_125 | Reformed Episcopal Church | 30 | 0 | 2.47 | 2.40 | 1.90 | -0.50 | 40.00 | 20.00 |  |
| DENOM_126 | Continuing Anglicanism | 30 | 0 | 2.33 | 2.37 | 2.00 | -0.37 | 36.70 | 16.70 |  |
| DENOM_127 | GAFCON | 30 | 0 | 2.80 | 2.87 | 2.33 | -0.53 | 86.70 | 43.30 |  |
| DENOM_128 | The Episcopal Church | 30 | 0 | 2.60 | 1.87 | 2.03 | 0.17 | 20.00 | 16.70 |  |
| DENOM_129 | Mar Thoma Syrian Church | 30 | 0 | 2.57 | 2.27 | 2.03 | -0.23 | 40.00 | 13.30 |  |
| DENOM_130 | Swiss Brethren | 30 | 0 | 2.40 | 2.20 | 2.20 | 0.00 | 20.00 | 36.70 |  |
| DENOM_131 | Mennonites | 30 | 0 | 1.80 | 2.07 | 2.20 | 0.13 | 6.70 | 36.70 |  |
| DENOM_132 | Hutterites | 30 | 0 | 2.03 | 2.30 | 2.17 | -0.13 | 30.00 | 23.30 |  |
| DENOM_133 | Münsterites | 30 | 0 | 1.67 | 2.27 | 1.47 | -0.80 | 26.70 | 3.30 |  |
| DENOM_134 | Old Order Amish | 30 | 0 | 2.23 | 2.33 | 2.23 | -0.10 | 33.30 | 26.70 |  |
| DENOM_135 | Mennonite Brethren | 30 | 0 | 2.67 | 2.37 | 2.37 | 0.00 | 36.70 | 43.30 |  |
| DENOM_136 | Brethren in Christ | 30 | 0 | 1.97 | 2.00 | 2.50 | 0.50 | 3.30 | 53.30 |  |
| DENOM_137 | Schwarzenau Brethren | 30 | 0 | 2.10 | 1.97 | 1.90 | -0.07 | 0.00 | 10.00 |  |
| DENOM_138 | Bruderhof Communities | 30 | 0 | 2.40 | 2.27 | 2.20 | -0.07 | 33.30 | 30.00 |  |
| DENOM_139 | General Baptists | 30 | 0 | 1.93 | 2.00 | 2.57 | 0.57 | 3.30 | 63.30 |  |
| DENOM_140 | Particular Baptists | 30 | 0 | 2.83 | 2.67 | 2.57 | -0.10 | 70.00 | 60.00 | yes |
| DENOM_141 | Seventh Day Baptists | 30 | 0 | 2.07 | 2.00 | 2.03 | 0.03 | 0.00 | 20.00 |  |
| DENOM_142 | American Baptist Churches USA | 30 | 0 | 1.87 | 1.37 | 2.00 | 0.63 | 3.30 | 30.00 |  |
| DENOM_143 | Primitive Baptists | 30 | 0 | 2.13 | 2.23 | 2.40 | 0.17 | 23.30 | 53.30 |  |
| DENOM_144 | Southern Baptist Convention | 29 | 1 | 3.10 | 2.21 | 2.52 | 0.31 | 44.80 | 65.50 |  |
| DENOM_145 | Landmark Baptists | 30 | 0 | 1.90 | 2.03 | 2.33 | 0.30 | 3.30 | 46.70 |  |
| DENOM_146 | Free Will Baptists | 30 | 0 | 2.27 | 2.10 | 2.13 | 0.03 | 20.00 | 20.00 |  |
| DENOM_147 | National Baptist Convention, USA, Inc. | 30 | 0 | 2.03 | 1.80 | 2.27 | 0.47 | 3.30 | 40.00 | yes |
| DENOM_148 | Independent Fundamental Baptists | 30 | 0 | 1.37 | 2.13 | 2.77 | 0.63 | 13.30 | 80.00 | yes |
| DENOM_149 | Naga Baptist Church | 30 | 0 | 2.23 | 2.20 | 2.00 | -0.20 | 23.30 | 16.70 |  |
| DENOM_150 | Spiritual Baptists | 30 | 0 | 1.77 | 1.90 | 1.97 | 0.07 | 3.30 | 13.30 |  |
| DENOM_151 | Westboro Baptist Church | 30 | 0 | 1.90 | 2.03 | 2.13 | 0.10 | 3.30 | 16.70 |  |
| DENOM_152 | Methodist Church of Great Britain | 30 | 0 | 2.13 | 2.07 | 2.30 | 0.23 | 6.70 | 36.70 |  |
| DENOM_153 | United Methodist Church | 30 | 0 | 3.07 | 1.67 | 2.23 | 0.57 | 20.00 | 36.70 |  |
| DENOM_154 | African Methodist Episcopal Church | 30 | 0 | 2.27 | 2.00 | 2.03 | 0.03 | 6.70 | 13.30 |  |
| DENOM_155 | Free Methodist Church | 30 | 0 | 2.37 | 2.17 | 2.10 | -0.07 | 16.70 | 13.30 |  |
| DENOM_156 | Presbyterian Church of Wales | 30 | 0 | 2.87 | 2.40 | 2.47 | 0.07 | 40.00 | 46.70 |  |
| DENOM_157 | The Salvation Army | 30 | 0 | 2.63 | 2.27 | 2.30 | 0.03 | 36.70 | 46.70 |  |
| DENOM_158 | Church of the Nazarene | 30 | 0 | 2.90 | 2.23 | 2.37 | 0.13 | 23.30 | 50.00 |  |
| DENOM_159 | Global Methodist Church | 30 | 0 | 2.97 | 2.30 | 2.47 | 0.17 | 40.00 | 63.30 |  |
| DENOM_160 | Church of God (Cleveland, Tennessee) | 30 | 0 | 2.57 | 2.30 | 2.17 | -0.13 | 30.00 | 33.30 |  |
| DENOM_161 | Church of God in Christ (COGIC) | 30 | 0 | 2.60 | 2.37 | 2.13 | -0.23 | 36.70 | 23.30 |  |
| DENOM_162 | International Pentecostal Holiness Church (IPHC) | 30 | 0 | 2.80 | 2.47 | 2.40 | -0.07 | 46.70 | 46.70 |  |
| DENOM_163 | Apostolic Faith Church | 30 | 0 | 2.87 | 2.53 | 2.30 | -0.23 | 53.30 | 36.70 |  |
| DENOM_164 | International Church of the Foursquare Gospel | 30 | 0 | 2.70 | 2.43 | 2.30 | -0.13 | 43.30 | 40.00 | yes |
| DENOM_165 | United Pentecostal Church International (UPCI) | 30 | 0 | 2.93 | 2.60 | 2.47 | -0.13 | 60.00 | 50.00 | yes |
| DENOM_166 | Pentecostal Assemblies of the World | 30 | 0 | 2.00 | 2.00 | 2.27 | 0.27 | 0.00 | 33.30 |  |
| DENOM_167 | Assemblies of God (World Fellowship) | 30 | 0 | 2.43 | 2.23 | 2.37 | 0.13 | 26.70 | 36.70 |  |
| DENOM_168 | The Apostolic Church (UK/Wales) | 30 | 0 | 2.53 | 2.20 | 2.27 | 0.07 | 33.30 | 30.00 |  |
| DENOM_169 | Vineyard Movement | 30 | 0 | 1.90 | 2.10 | 2.17 | 0.07 | 10.00 | 36.70 |  |
| DENOM_170 | Calvary Chapel | 30 | 0 | 2.30 | 2.17 | 2.50 | 0.33 | 20.00 | 60.00 |  |
| DENOM_171 | Universal Church of the Kingdom of God | 30 | 0 | 1.97 | 2.00 | 1.80 | -0.20 | 0.00 | 6.70 |  |
| DENOM_172 | Redeemed Christian Church of God | 30 | 0 | 1.93 | 2.57 | 2.10 | -0.47 | 56.70 | 26.70 |  |
| DENOM_173 | Living Faith Church Worldwide | 30 | 0 | 1.40 | 1.87 | 2.23 | 0.37 | 16.70 | 43.30 | yes |
| DENOM_174 | Word of Life (Livets Ord) | 30 | 0 | 2.00 | 1.97 | 1.93 | -0.03 | 0.00 | 6.70 |  |
| DENOM_175 | Hillsong Church | 30 | 0 | 2.00 | 2.47 | 2.07 | -0.40 | 50.00 | 26.70 |  |
| DENOM_176 | Zion Christian Church (ZCC) | 30 | 0 | 1.73 | 1.97 | 1.50 | -0.47 | 0.00 | 3.30 |  |
| DENOM_177 | Kimbanguist Church | 30 | 0 | 1.97 | 1.93 | 2.03 | 0.10 | 0.00 | 10.00 |  |
| DENOM_178 | Church of God with Signs Following | 30 | 0 | 2.17 | 1.97 | 1.90 | -0.07 | 0.00 | 10.00 |  |
| DENOM_179 | Shakers (United Society of Believers) | 30 | 0 | 3.07 | 1.90 | 2.63 | 0.73 | 0.00 | 70.00 |  |
| DENOM_180 | Churches of Christ (A Cappella) | 30 | 0 | 2.70 | 2.07 | 2.67 | 0.60 | 6.70 | 66.70 |  |
| DENOM_181 | International Churches of Christ (ICOC) | 30 | 0 | 1.87 | 2.00 | 2.07 | 0.07 | 0.00 | 16.70 |  |
| DENOM_182 | Christian Church (Disciples of Christ) | 30 | 0 | 2.40 | 1.73 | 2.07 | 0.33 | 0.00 | 16.70 |  |
| DENOM_183 | Christian Churches and Churches of Christ (Independent) | 30 | 0 | 2.27 | 2.00 | 2.20 | 0.20 | 0.00 | 23.30 |  |
| DENOM_184 | The Church of Jesus Christ of Latter-day Saints (LDS) | 30 | 0 | 3.13 | 2.57 | 2.63 | 0.07 | 63.30 | 66.70 |  |
| DENOM_185 | Community of Christ | 30 | 0 | 2.83 | 2.20 | 1.90 | -0.30 | 33.30 | 13.30 |  |
| DENOM_186 | Mormon Fundamentalism | 30 | 0 | 2.67 | 1.87 | 2.37 | 0.50 | 0.00 | 56.70 | yes |
| DENOM_187 | Seventh-day Adventist Church | 30 | 0 | 2.80 | 2.83 | 2.53 | -0.30 | 83.30 | 56.70 |  |
| DENOM_188 | Advent Christian Church | 30 | 0 | 3.67 | 2.33 | 2.80 | 0.47 | 46.70 | 80.00 | yes |
| DENOM_189 | Church of God (Seventh Day) | 30 | 0 | 3.67 | 2.67 | 2.83 | 0.17 | 70.00 | 83.30 |  |
| DENOM_190 | Jehovah's Witnesses | 30 | 0 | 3.43 | 3.00 | 2.80 | -0.20 | 100.00 | 80.00 |  |
| DENOM_191 | Christadelphians | 30 | 0 | 3.53 | 2.97 | 2.70 | -0.27 | 96.70 | 80.00 |  |
| DENOM_192 | Christian Science | 28 | 2 | 3.43 | 2.46 | 2.36 | -0.11 | 46.40 | 42.90 |  |
| DENOM_193 | Unity Church | 30 | 0 | 3.80 | 2.90 | 2.73 | -0.17 | 90.00 | 76.70 |  |
| DENOM_194 | New Church (Swedenborgianism) | 30 | 0 | 2.43 | 2.93 | 2.37 | -0.57 | 93.30 | 43.30 |  |
| DENOM_195 | Iglesia ni Cristo | 30 | 0 | 3.13 | 2.80 | 2.77 | -0.03 | 80.00 | 80.00 |  |
| DENOM_196 | Exclusive Brethren (Plymouth Brethren) | 30 | 0 | 3.53 | 2.90 | 2.80 | -0.10 | 90.00 | 80.00 |  |
| DENOM_197 | Open Brethren (Plymouth Brethren) | 30 | 0 | 1.20 | 1.97 | 2.27 | 0.30 | 0.00 | 26.70 | yes |
| DENOM_198 | New Apostolic Church | 30 | 0 | 2.87 | 2.60 | 2.27 | -0.33 | 60.00 | 33.30 |  |
| DENOM_199 | Christ Community Church (Zion City) | 30 | 0 | 1.53 | 1.87 | 1.93 | 0.07 | 0.00 | 13.30 |  |
| DENOM_200 | The Family International (Children of God) | 30 | 0 | 3.00 | 2.17 | 2.50 | 0.33 | 20.00 | 53.30 |  |
| DENOM_201 | Unification Church | 30 | 0 | 3.00 | 1.93 | 2.47 | 0.53 | 0.00 | 50.00 |  |
| DENOM_202 | La Luz del Mundo | 30 | 0 | 2.07 | 1.90 | 2.07 | 0.17 | 0.00 | 16.70 |  |
| DENOM_203 | Shincheonji Church of Jesus | 30 | 0 | 2.57 | 1.87 | 2.43 | 0.57 | 0.00 | 53.30 |  |
| DENOM_204 | World Mission Society Church of God | 30 | 0 | 2.00 | 2.00 | 2.10 | 0.10 | 0.00 | 20.00 |  |
| DENOM_205 | Brotherhood of the Cross and Star | 30 | 0 | 3.23 | 2.43 | 2.53 | 0.10 | 56.70 | 56.70 |  |
| DENOM_206 | Christian Identity | 30 | 0 | 2.70 | 2.00 | 1.90 | -0.10 | 0.00 | 6.70 |  |
| DENOM_207 | Black Hebrew Israelites | 30 | 0 | 1.90 | 1.90 | 1.47 | -0.43 | 0.00 | 0.00 | yes |
| DENOM_208 | Christian Spiritualist Church | 30 | 0 | 2.00 | 1.90 | 1.73 | -0.17 | 0.00 | 0.00 |  |
| DENOM_209 | The Way International | 30 | 0 | 1.80 | 1.97 | 2.00 | 0.03 | 0.00 | 13.30 |  |
| DENOM_210 | Emerging Church | 30 | 0 | 1.57 | 1.23 | 1.60 | 0.37 | 0.00 | 0.00 |  |
| DENOM_211 | Lectorium Rosicrucianum | 30 | 0 | 2.70 | 1.83 | 1.97 | 0.13 | 0.00 | 10.00 |  |
| DENOM_212 | Self-Realization Fellowship | 30 | 0 | 1.90 | 1.60 | 1.73 | 0.13 | 0.00 | 3.30 |  |
| DENOM_213 | Church of Almighty God | 30 | 0 | 1.93 | 1.50 | 1.97 | 0.47 | 0.00 | 23.30 |  |
| DENOM_214 | Local Churches (Living Stream Ministry) | 30 | 0 | 2.03 | 1.87 | 2.43 | 0.57 | 0.00 | 46.70 |  |
| DENOM_215 | Cherubim and Seraphim (C&S) | 30 | 0 | 1.47 | 1.60 | 1.87 | 0.27 | 0.00 | 3.30 | yes |
| DENOM_216 | Christ Apostolic Church (CAC) | 30 | 0 | 2.23 | 1.67 | 1.97 | 0.30 | 0.00 | 13.30 |  |
| DENOM_217 | Three-Self Patriotic Movement (TSPM) | 30 | 0 | 2.43 | 2.00 | 1.90 | -0.10 | 0.00 | 13.30 |  |
| DENOM_218 | Chinese House Church Movement | 30 | 0 | 2.77 | 2.00 | 2.63 | 0.63 | 0.00 | 66.70 |  |
| DENOM_219 | African Orthodox Church | 30 | 0 | 3.43 | 2.23 | 2.17 | -0.07 | 43.30 | 26.70 |  |
| DENOM_220 | Believers Eastern Church | 30 | 0 | 2.37 | 1.97 | 1.93 | -0.03 | 0.00 | 6.70 |  |
| DENOM_221 | Religious Society of Friends (Unprogrammed/Liberal) | 30 | 0 | 2.47 | 2.07 | 1.97 | -0.10 | 10.00 | 20.00 |  |
| DENOM_222 | Conservative Friends | 30 | 0 | 3.03 | 2.00 | 2.27 | 0.27 | 16.70 | 26.70 |  |
| DENOM_223 | Evangelical Friends Church International | 30 | 0 | 3.10 | 2.20 | 2.20 | 0.00 | 20.00 | 26.70 |  |
| DENOM_224 | Christian and Missionary Alliance | 30 | 0 | 3.13 | 2.30 | 2.60 | 0.30 | 43.30 | 66.70 |  |
| DENOM_225 | Evangelical Free Church of America | 30 | 0 | 2.23 | 2.47 | 1.97 | -0.50 | 46.70 | 20.00 |  |
| DENOM_226 | Evangelical Covenant Church (ECC) | 30 | 0 | 2.17 | 1.87 | 2.13 | 0.27 | 0.00 | 20.00 | yes |
| DENOM_227 | Independent Bible Churches | 30 | 0 | 2.47 | 2.03 | 2.57 | 0.53 | 3.30 | 56.70 |  |
| DENOM_228 | Seeker-Sensitive Movement | 30 | 0 | 2.97 | 2.17 | 2.50 | 0.33 | 40.00 | 56.70 |  |
| DENOM_229 | Progressive Christianity | 30 | 0 | 2.57 | 2.10 | 1.77 | -0.33 | 30.00 | 0.00 | yes |
| DENOM_230 | Messianic Judaism | 30 | 0 | 2.67 | 2.30 | 2.07 | -0.23 | 33.30 | 20.00 |  |

## Basis types

| Recorded basis | Items | Answered | Silences | Ev mean | Old cert mean | New cert mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |

| written_only | 4113 | 4102 | 11 | 2.86 | 2.35 | 2.33 |
| mixed | 497 | 497 | 0 | 2.04 | 1.73 | 2.04 |
| inferred_only | 2290 | 2277 | 13 | 1.63 | 1.63 | 1.92 |
| none | 0 | 0 | 0 | n/a | n/a | n/a |

## Validation warnings

None.
