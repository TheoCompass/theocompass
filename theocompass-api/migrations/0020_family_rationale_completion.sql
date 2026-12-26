-- 0020: complete family rationales for the remaining written family source rows.
-- 0019 gave every denomination one sourced rationale; a few denominations cite more
-- than one written family source, so the remaining 70 rows get their own rationale.
-- Descriptions fill empty values only, keeping the migration idempotent.
UPDATE source_refs SET description = 'Jewish Encyclopedia entry on the Nazarenes, a Torah-observant Jewish Christian group of the early church era.'
WHERE id = 504 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia account of the Ebionites, an ascetic Law-keeping Jewish Christian sect outside the mainstream church.'
WHERE id = 518 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia entry on the Elchasaites, a Jewish-Christian baptist sect, classed with early Jewish Christian groups.'
WHERE id = 535 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Encyclopedia overview of the Simonians, followers of Simon of Samaria, one of the ancient Gnostic sects.'
WHERE id = 563 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Academic reference article on Cerinthus, an early Gnostic-leaning teacher whose separation of Jesus and Christ typifies Gnostic teaching.'
WHERE id = 581 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia entry on Cerinthus, a Gnostic-leaning early heretic placing him among the ancient Gnostic sects.'
WHERE id = 582 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Epiphanius''s heresiology Panarion 28, a primary hostile witness describing the Cerinthians as a Gnostic-leaning sect.'
WHERE id = 583 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on Cerinthus, the Gnostic-leaning teacher whose followers formed one of the ancient Gnostic sects.'
WHERE id = 584 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia note on the Nicolaites of Revelation, an obscure sect counted among the ancient Gnostic sects.'
WHERE id = 604 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia overview of Nicolaism, the antinomian sect of Revelation counted with the ancient Gnostic sects.'
WHERE id = 605 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Society of Saint Pius X, the traditionalist Catholic fraternity rejecting Vatican II reforms.'
WHERE id = 2881 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'DiVA study on sedevacantism and the papal vacancy thesis, a traditionalist Catholic movement inside the Latin-rite world.'
WHERE id = 2893 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia overview of the Catholic Church in China, background to the state-approved Patriotic Association within Chinese Catholicism.'
WHERE id = 2905 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'CHARIS profile introducing the Catholic Charismatic Renewal, a Spirit-centred renewal movement inside the Roman Catholic Church.'
WHERE id = 2917 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catechism of the Catholic Church, the official Latin-rite doctrinal baseline for movements and institutions such as Opus Dei.'
WHERE id = 2929 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Definitive Statutes of the Neocatechumenal Way, a lay formation movement of small communities within the Latin-rite Catholic Church.'
WHERE id = 2938 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Indian Orthodox Church UK page on church administration, the autocephalous Malankara church of Oriental Orthodox faith.'
WHERE id = 2957 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia article on the Raskolniks, Russian Old Believers who rejected the seventeenth-century reforms and kept the old rites.'
WHERE id = 2976 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Article on Paulician dualism and military role, situating the medieval Armenian-Anatolian sect within dualist church currents.'
WHERE id = 3025 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia chronology of Byzantine iconoclasm, the imperial church policy that defined the Iconoclast period within Eastern Orthodoxy.'
WHERE id = 3038 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'UCL study of Ukrainian Stundists and Russian Jews, background to Russian sectarians adopting Old Testament practice.'
WHERE id = 3050 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Encyclopedia.com article on the Living Church movement, the Soviet-backed 1922 schism of the Russian Orthodox Church.'
WHERE id = 3062 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'ROCOR Western Rite Communities page explaining Western Rite Orthodoxy, canonical Eastern Orthodox parishes worshipping with restored Western liturgies.'
WHERE id = 3075 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Thesis on Cathar dualism and its suppression, documenting the dualist church lineage of the medieval Cathars.'
WHERE id = 3088 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'History page of the Liberal Catholic Church, an independent Catholic body blending liturgy with Theosophical esotericism.'
WHERE id = 3097 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'New Catholic Encyclopedia article on the Philippine Independent Church, the independent Catholic body founded in 1902 outside Roman authority.'
WHERE id = 3108 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Brazilian Catholic Apostolic Church, separating from Rome under Bishop Carlos Duarte Costa.'
WHERE id = 3120 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Pontifical documents of the Palmarian Church, a traditionalist Catholic schism claiming a relocated Holy See.'
WHERE id = 3132 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Community of the Lady of All Nations, the Marian movement behind the schismatic Army of Mary.'
WHERE id = 3144 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wiley reference entry on liberation theology and base communities, a reform movement inside Latin American Catholicism.'
WHERE id = 3154 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Constitution of the Syriac Orthodox Church, the Miaphysite West Syriac body of the Oriental Orthodox communion.'
WHERE id = 3189 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Britannica article on the Ethiopian Orthodox Tewahedo Church, a Miaphysite Oriental Orthodox church with distinctive Old Testament practice.'
WHERE id = 3200 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian sectarian source ''The Living Book'', a primary text associated with the Doukhobors, Spiritual Christian pacifists.'
WHERE id = 3222 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = '1805 petition to Tsar Alexander I, a primary self-confession of the Molokans, Russian Bible-centred sectarians.'
WHERE id = 3233 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Catholic Encyclopedia article on Utraquism, the moderate Hussite wing demanding the chalice for the laity while keeping traditional doctrine.'
WHERE id = 5141 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Atwood''s theology of the Czech Brethren from Hus to Comenius, the pacifist Hussite offshoot within the proto-Reformation dissent.'
WHERE id = 5155 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Bohemica Olomucensia study of the Adamites, a radical Hussite sect seeking Edenic innocence and rejecting church rites.'
WHERE id = 5164 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Church History article on chiliasm and the Hussite revolution, context for radical Hussite sects and their proto-Reformation dissent.'
WHERE id = 5165 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Brethren of the Free Spirit, the medieval mystical heresy teaching the perfected soul above law.'
WHERE id = 5182 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = '1911 Britannica entry on Savonarola, the Florentine friar whose followers formed a reform movement inside Catholicism.'
WHERE id = 5192 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'ReformedWiki article on the Confessing Church, the German Lutheran resistance to Nazi church control issuing Barmen.'
WHERE id = 5296 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Dissertation on Segarelli, Fra Dolcino and the Order of Apostles, itinerant apostolic preachers later radicalised under Dolcino.'
WHERE id = 5303 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Britannica article on the Brethren of the Common Life, lay piety communities within the late-medieval Catholic Church.'
WHERE id = 5311 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Rufus Jones''s essay on the Friends of God, the loose medieval mystical network within Latin-rite Catholicism.'
WHERE id = 5320 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Schaff''s church history chapter on the Friends of God, medieval mystics inside the Latin-rite Catholic world.'
WHERE id = 5321 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'BBC Religions profile of the Church of Scotland, the national Reformed Presbyterian church governed by elders and synods.'
WHERE id = 5478 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Reformed Episcopal Church beliefs page, an evangelical Anglican body founded in 1873 rejecting high-church ritual.'
WHERE id = 7146 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Reformed Episcopal Church doctrinal statement, an evangelical Anglican denomination teaching Protestant doctrine within the Anglican family.'
WHERE id = 7147 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'GAFCON Nairobi Communique, the Global Anglican Future Conference network affirming the Jerusalem Declaration within the Anglican family.'
WHERE id = 7161 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = '''In the Shadow of Savage Wolves'' (Brill), a study of the radical Munster Anabaptist kingdom of 1534-1535.'
WHERE id = 7203 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = '''Pilgrimage of Faith'' history of the Mennonite Brethren, the 1860 Pietist renewal movement among Russian Mennonites.'
WHERE id = 7221 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Baptist Center journal article on the General Baptists, the first English Baptist body, Arminian in theology.'
WHERE id = 7251 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Seventh Day Baptists, Sabbatarian Baptists worshipping on Saturday since the seventeenth century.'
WHERE id = 7265 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Review of Bryan Ball''s The Seventh-Day Men, scholarly study of the Sabbatarian Baptists and their Saturday worship.'
WHERE id = 7266 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the American Baptist Churches USA, the mainline Baptist denomination rooted in the Triennial Convention.'
WHERE id = 7274 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Confession of the Free-Will Baptists, the 1834 creed of an evangelical Baptist body teaching universal atonement.'
WHERE id = 7300 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Free Will Baptist handbook in ONE Magazine, presenting the denominational identity of this evangelical Baptist body.'
WHERE id = 7301 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the National Baptist Convention USA, the largest African American Baptist denomination formed in 1895.'
WHERE id = 7311 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Shakers, the celibate communal sect led by Ann Lee practising ecstatic dance.'
WHERE id = 8946 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Community of Christ, the Reorganised Latter Day Saint church formerly called RLDS, now stressing peace.'
WHERE id = 8981 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Britannica article on Christian Science, the church founded by Mary Baker Eddy teaching spiritual healing through divine Mind.'
WHERE id = 9023 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Encyclopedia.com entry on Unity, the New Thought movement of the Fillmores teaching practical Christianity and affirmative prayer.'
WHERE id = 9033 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on Swedenborgianism, the New Church reading inner spiritual senses in Scripture and affirming one divine person.'
WHERE id = 9041 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'ADL backgrounder on the Christian Identity movement, a decentralised white supremacist theology claiming Europeans are biblical Israelites.'
WHERE id = 10624 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on Spiritualist churches, Christian worship blended with mediumship and belief the dead can be contacted.'
WHERE id = 10642 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'US State Department religious freedom report excerpts on China, background to the state-recognised Three-Self Patriotic Movement.'
WHERE id = 10700 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'UCANews article on Believers Eastern Church and its founder, an evangelical body with episcopal liturgy and Gospel for Asia roots.'
WHERE id = 10719 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Britannica article on Quakers, the Religious Society of Friends meeting in silent, unprogrammed worship without clergy.'
WHERE id = 10723 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'New England Yearly Meeting history sketch, background on Conservative Friends keeping silent worship, plain dress and traditional teaching.'
WHERE id = 10731 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Wikipedia article on the Evangelical Covenant Church, the Swedish Lutheran Pietist denomination founded in 1885 stressing new birth.'
WHERE id = 10759 AND field_name = 'family' AND TRIM(description) = '';
