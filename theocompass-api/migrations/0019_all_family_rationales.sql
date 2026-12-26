-- 0019: a sourced family rationale for every denomination (all 230).
-- The 80 records that already carried a written family source get the rationale on
-- their first written family row; the other 148 get a Wikipedia family source with
-- the rationale. Descriptions fill empty values only and inserts are idempotent.

UPDATE source_refs SET description = 'Churches founded by Paul admitting Gentiles without circumcision; part of the early apostolic pre-Nicene world.'
WHERE id = 477 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'The late first-century community behind the Gospel and Letters of John; an apostolic-age, pre-Nicene church.'
WHERE id = 489 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Torah-observant Jewish Christians who fled to Pella and honoured Jesus as God''s Son; an early Jewish Christian group.'
WHERE id = 503 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Ascetic, Law-observant Jewish Christians rejecting Paul and often Jesus'' divinity; an early Jewish Christian movement.'
WHERE id = 517 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Jewish baptist sect in Mesopotamia requiring repeated immersion and keeping the Law; an early Jewish Christian group.'
WHERE id = 534 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'The church between the apostolic age and Nicaea (325), a period rather than an organisation; the pre-Nicene church itself.'
WHERE id = 550 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Second-century Gnostic sect founded by Simon of Samaria honouring him as great power of God; an ancient Gnostic sect.'
WHERE id = 562 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Gnostic-leaning sect of Cerinthus distinguishing Jesus and Christ and positing a lesser creator; an ancient Gnostic sect.'
WHERE id = 580 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Obscure first-century sect named in Revelation and accused of immorality; counted among the ancient Gnostic sects.'
WHERE id = 603 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Apocalyptic rigorist movement claiming new revelation through the Paraclete, featuring female prophets; an early schismatic, ascetic movement.'
WHERE id = 1898 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Modalists holding Father, Son and Spirit to be three modes of one person; an early nontrinitarian movement.'
WHERE id = 1900 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Followers of Paul of Samosata teaching Christ became divine through union with God''s wisdom; an early nontrinitarian movement.'
WHERE id = 1901 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Fourth-century party denying the Son''s co-eternity and consubstantiality with the Father; the central early nontrinitarian movement.'
WHERE id = 1902 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Mendicant order founded by Francis of Assisi within the Roman Catholic Church; a Latin-rite religious order.'
WHERE id = 2862 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Mendicant preaching and study order founded by Dominic de Guzman; a religious order within the Latin-rite Catholic Church.'
WHERE id = 2867 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Religious order founded by Ignatius of Loyola in 1540 with a special papal vow; a Latin-rite Catholic order.'
WHERE id = 2872 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Medieval dualist movement of Languedoc and northern Italy rejecting matter and Catholic sacraments; a dualist church in the Marcionite-Cathar lineage.'
WHERE id = 3087 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Independent church blending Catholic liturgy and rites with Theosophical esotericism; an independent Catholic church outside Rome.'
WHERE id = 3096 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Independent national church founded in 1902 in the Philippines, retaining Catholic worship; an independent Catholic church outside papal authority.'
WHERE id = 3107 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Independent Brazilian church founded in 1945 by Bishop Carlos Duarte Costa; an independent Catholic church outside Rome.'
WHERE id = 3119 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Traditionalist Catholic priestly fraternity rejecting Vatican II reforms, in irregular canonical status; a traditionalist Catholic movement.'
WHERE id = 2880 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Traditionalist Catholics holding the papal see vacant since 1958 because later popes embraced heresy; a traditionalist Catholic movement.'
WHERE id = 2892 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Traditionalist Catholic schism founded by Clemente Dominguez y Gomez claiming a relocated Holy See; a traditionalist Catholic movement.'
WHERE id = 3131 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'State-approved association of Chinese Catholics historically ordaining bishops without papal mandate; placed with the Latin-rite Catholic Church.'
WHERE id = 2904 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Movement within the Catholic Church practising baptism in the Spirit, tongues and prophecy; a Charismatic movement inside the Roman Catholic Church.'
WHERE id = 2916 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Personal prelature of the Roman Catholic Church founded by Josemaria Escriva in 1928; a Latin-rite Catholic institution.'
WHERE id = 2928 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Roman Catholic lay formation movement of small post-baptismal communities; a movement within the Latin-rite Catholic Church.'
WHERE id = 2937 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Quebec-based Marian movement of Marie-Paule Giguere, condemned for unorthodox teachings about Mary; a Latin-rite Catholic movement.'
WHERE id = 3143 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Theological school stressing the preferential option for the poor within Latin American Catholicism; a movement inside Latin-rite Catholicism.'
WHERE id = 3153 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Local and ethnic devotional traditions blending Catholic rites and saints with indigenous customs; a current within Latin-rite Catholicism.'
WHERE id = 3163 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'East Syriac church accepting the first two councils and centred in Persia; the Church of the East itself.'
WHERE id = 3171 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Ancient Miaphysite church, Armenia''s state religion since 301, rejecting the Council of Chalcedon; an Oriental Orthodox church.'
WHERE id = 2947 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Egyptian Miaphysite church led by the Pope of Alexandria and rejecting the Council of Chalcedon; an Oriental Orthodox church.'
WHERE id = 3179 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Miaphysite West Syriac-rite church tracing its see to Antioch and honouring Syriac liturgy; an Oriental Orthodox church.'
WHERE id = 3188 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Ethiopian Miaphysite church venerating the tabot and observing Old Testament practices such as the Saturday Sabbath; an Oriental Orthodox church.'
WHERE id = 3199 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Autocephalous Kerala church of St Thomas Christians, Miaphysite since the Coonan Cross Oath; an Oriental Orthodox church.'
WHERE id = 2956 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian Orthodox separatists keeping pre-Nikon rites after rejecting the seventeenth-century reforms; an Eastern Orthodox Old-Rite body.'
WHERE id = 2975 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian-speaking Old Believers of the Danube Delta keeping the pre-Nikon Old Rite; an Eastern Orthodox Old-Rite church.'
WHERE id = 2985 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Traditionalist Orthodox groups separating after the 1924 calendar reform and keeping the Julian calendar; Eastern Orthodox Old Calendarist churches.'
WHERE id = 2999 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Monastic church of the Irish, Britons, Picts and Scots with its own Easter computus and tonsure; the historic Celtic church.'
WHERE id = 3012 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Medieval Armenian-Anatolian dualist movement claiming fidelity to Paul''s gospel; a link in the Marcionite-Cathar dualist chain.'
WHERE id = 3024 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Medieval Balkan dualists teaching the material world came from Satan and rejecting church hierarchy; a dualist church in the Marcionite-Cathar lineage.'
WHERE id = 3210 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'The Byzantine imperial church of the Iconoclast periods (726-843) condemning icon veneration; an Eastern Orthodox church.'
WHERE id = 3037 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian Spiritual Christian pacifists rejecting liturgy, icons and priesthood for direct divine experience; a Russian sectarian movement.'
WHERE id = 3221 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian Bible-centred sectarians rejecting the Orthodox hierarchy, icons and rites, practising congregational worship; a Russian Spiritual Christian movement.'
WHERE id = 3232 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Russian peasants adopting Old Testament law, the Saturday Sabbath and circumcision while rejecting Orthodoxy; a Russian sectarian movement.'
WHERE id = 3049 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Soviet-backed schism of 1922 from the Russian Orthodox Church permitting married clergy; an Eastern Orthodox body.'
WHERE id = 3061 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Canonical Eastern Orthodox congregations in Antiochian and Russian jurisdictions worshipping with restored Western liturgies; Eastern Orthodox communities.'
WHERE id = 3074 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Moderate Hussite wing demanding the chalice for the laity while keeping traditional doctrine; a proto-Reformation medieval dissenting movement.'
WHERE id = 5140 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Pacifist Hussite offshoot stressing the Sermon on the Mount and simple living; a proto-Reformation medieval dissenting movement.'
WHERE id = 5154 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Radical Hussite sect seeking Edenic innocence and rejecting church rites and marriage; a proto-Reformation medieval dissenting movement.'
WHERE id = 5163 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Itinerant apostolic preachers rejecting clerical wealth, later radicalised into armed insurgency under Dolcino; a proto-Reformation medieval dissenting movement.'
WHERE id = 5302 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Lay piety communities without vows stressing inner spirituality and education; a movement within the Latin-rite Catholic Church.'
WHERE id = 5310 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Loose network of medieval mystics seeking direct union with God; a movement within the Latin-rite Catholic Church.'
WHERE id = 5319 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Diffuse medieval mystical heresy teaching the perfected soul is above moral law; a proto-Reformation medieval dissenting movement.'
WHERE id = 5181 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Florence followers of the friar Savonarola and his reform republic; a movement within the Latin-rite Catholic Church.'
WHERE id = 5191 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'German Lutheran resistance to Nazi church control, issuing the Barmen Declaration of 1934; a Lutheran confessional movement.'
WHERE id = 5295 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Scotland''s national Presbyterian church, governed by elders and synods and accepting the Westminster Confession; a Reformed church.'
WHERE id = 5477 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Evangelical Anglican church founded in 1873 by Episcopalians rejecting Catholic ritual and stressing Protestant doctrine; an Anglican church.'
WHERE id = 7145 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Global network of Anglican leaders founded in 2008 affirming the Jerusalem Declaration; an Anglican realignment movement.'
WHERE id = 7160 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Radical Anabaptists who seized Munster in 1534-1535 to build a New Jerusalem with polygamy and common property; an Anabaptist movement.'
WHERE id = 7202 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Mennonite renewal movement founded in 1860 among Russian Mennonites, shaped by Pietism and stressing conversion; an Anabaptist church.'
WHERE id = 7220 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'The first English Baptists, Arminian in theology and holding Christ died for all; a Baptist church.'
WHERE id = 7250 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Sabbatarian Baptists worshipping on Saturday since around 1650, whose American congregations later influenced Adventism; a Baptist church.'
WHERE id = 7264 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Mainline US Baptist denomination from the 1814 Triennial Convention, ecumenical and ordaining women; a Baptist church.'
WHERE id = 7273 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Evangelical Baptists teaching Christ died for all, salvation can be forfeited and foot washing; a Baptist church.'
WHERE id = 7299 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Largest African American Baptist denomination, formed in 1895 to unite Black congregations, combining congregational polity with evangelism; a Baptist church.'
WHERE id = 7310 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Celibate, communal prophetic sect led by Ann Lee, practising ecstatic dance and gender equality; the Shakers themselves.'
WHERE id = 8945 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Mainline, liberal branch of the Stone-Campbell movement practising weekly open communion and ecumenical dialogue; a Restorationist church.'
WHERE id = 8965 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Reorganised Latter Day Saint church, formerly RLDS, now stressing peace and social justice; a Latter-day Saints church.'
WHERE id = 8980 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Church founded by Mary Baker Eddy teaching God is divine Mind and prayer brings healing; Christian Science itself.'
WHERE id = 9022 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'New Thought movement founded by the Fillmores in 1889 teaching practical Christianity and affirmative prayer; a modern esoteric movement.'
WHERE id = 9032 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Swedenborgian church reading inner spiritual senses in the Bible and affirming one divine person; the Swedenborgian New Church.'
WHERE id = 9040 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Decentralised white supremacist theology claiming Europeans are biblical Israelites and Jews are satanic; an Israelite identity movement.'
WHERE id = 10623 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Christian worship blended with mediumship and the belief that the dead can be contacted; a modern esoteric spiritualist movement.'
WHERE id = 10641 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'China''s state-recognised Protestant umbrella founded in 1954 on the Three-Self principle; the Three-Self Patriotic Movement itself.'
WHERE id = 10699 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Evangelical body of Gospel for Asia roots that adopted episcopal liturgy while keeping evangelical theology; a modern independent evangelical church.'
WHERE id = 10718 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Unprogrammed, liberal Quaker branch meeting in silence without clergy, emphasising the Inner Light; the Religious Society of Friends.'
WHERE id = 10722 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Quaker branch keeping silent worship, plain dress and speech, and traditional Christian teaching; a Conservative Friends body.'
WHERE id = 10730 AND field_name = 'family' AND TRIM(description) = '';
UPDATE source_refs SET description = 'Swedish Lutheran Pietist denomination of 1885 stressing new birth and congregational autonomy; a modern evangelical church.'
WHERE id = 10758 AND field_name = 'family' AND TRIM(description) = '';

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_001', 'family', 'Wikipedia, "Early Christianity"', 'The original Jerusalem community and apostolic missions, the shared root of all later Catholic, Orthodox and Oriental traditions.', 'https://en.wikipedia.org/wiki/Early_Christianity', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_001' AND field_name = 'family' AND citation_text = 'Wikipedia, "Early Christianity"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_011', 'family', 'Wikipedia, "Basilides"', 'Alexandrian Gnostic school of Basilides teaching emanation cosmogony, a suffering Christ and secret gnosis; a classic ancient Gnostic sect.', 'https://en.wikipedia.org/wiki/Basilides', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_011' AND field_name = 'family' AND citation_text = 'Wikipedia, "Basilides"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_012', 'family', 'Wikipedia, "Valentinianism"', 'Second-century Gnostic school of Valentinus with its Pleroma myth and allegorical exegesis; a major ancient Gnostic sect.', 'https://en.wikipedia.org/wiki/Valentinianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_012' AND field_name = 'family' AND citation_text = 'Wikipedia, "Valentinianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_013', 'family', 'Wikipedia, "Marcionism"', 'Marcion''s second-century church rejecting the Old Testament Creator and cutting scripture to Paul and Luke; the fountainhead of the dualist lineage.', 'https://en.wikipedia.org/wiki/Marcionism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_013' AND field_name = 'family' AND citation_text = 'Wikipedia, "Marcionism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_014', 'family', 'Wikipedia, "Sethianism"', 'Gnostic movement venerating Seth as spiritual ancestor and teaching the Demiurge Yaldabaoth; a main ancient Gnostic current.', 'https://en.wikipedia.org/wiki/Sethianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_014' AND field_name = 'family' AND citation_text = 'Wikipedia, "Sethianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_015', 'family', 'Wikipedia, "Carpocrates"', 'Alexandrian Gnostic sect founded by Carpocrates, accused of libertine antinomianism; placed among the ancient Gnostic sects.', 'https://en.wikipedia.org/wiki/Carpocrates', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_015' AND field_name = 'family' AND citation_text = 'Wikipedia, "Carpocrates"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_016', 'family', 'Wikipedia, "Encratites"', 'Second-century ascetics rejecting marriage, wine and meat as perpetuating the fallen world; an early rigorist, ascetic movement.', 'https://en.wikipedia.org/wiki/Encratites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_016' AND field_name = 'family' AND citation_text = 'Wikipedia, "Encratites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_018', 'family', 'Wikipedia, "Quartodecimanism"', 'Churches keeping Easter on 14 Nisan whatever the weekday; an early calendar dispute classed with rigorist and ascetic movements.', 'https://en.wikipedia.org/wiki/Quartodecimanism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_018' AND field_name = 'family' AND citation_text = 'Wikipedia, "Quartodecimanism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_019', 'family', 'Wikipedia, "Alogi"', 'Third-century Asia Minor group denying John''s Gospel and Logos theology; classed among early movements outside Nicene Trinitarian faith.', 'https://en.wikipedia.org/wiki/Alogi', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_019' AND field_name = 'family' AND citation_text = 'Wikipedia, "Alogi"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_020', 'family', 'Wikipedia, "Theodotus of Byzantium"', 'Adoptionist followers of Theodotus holding Jesus was a tested man made divine; a dynamic monarchian, early nontrinitarian movement.', 'https://en.wikipedia.org/wiki/Theodotus_of_Byzantium', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_020' AND field_name = 'family' AND citation_text = 'Wikipedia, "Theodotus of Byzantium"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_022', 'family', 'Wikipedia, "Novatianism"', 'Rigorist schism after the Decian persecution refusing communion to the lapsed; the Church of the Pure, an early rigorist movement.', 'https://en.wikipedia.org/wiki/Novatianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_022' AND field_name = 'family' AND citation_text = 'Wikipedia, "Novatianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_024', 'family', 'Wikipedia, "Manichaeism"', 'Mani''s third-century dualist world religion in a Christian milieu; the central link in the Marcionite-Cathar dualist chain.', 'https://en.wikipedia.org/wiki/Manichaeism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_024' AND field_name = 'family' AND citation_text = 'Wikipedia, "Manichaeism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_025', 'family', 'Wikipedia, "Melitians"', 'Egyptian rigorist schism under Melitius of Lycopolis over the lapsed; an early rigorist movement parallel to Donatism.', 'https://en.wikipedia.org/wiki/Melitians', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_025' AND field_name = 'family' AND citation_text = 'Wikipedia, "Melitians"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_026', 'family', 'Wikipedia, "Donatism"', 'Major North African rigorist church rejecting clergy who handed over scriptures; an early schism over discipline and purity.', 'https://en.wikipedia.org/wiki/Donatism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_026' AND field_name = 'family' AND citation_text = 'Wikipedia, "Donatism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_028', 'family', 'Wikipedia, "Borborites"', 'Late Gnostic sect known mainly through hostile heresiologists accusing it of ritual obscenity; an ancient Gnostic sect.', 'https://en.wikipedia.org/wiki/Borborites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_028' AND field_name = 'family' AND citation_text = 'Wikipedia, "Borborites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_029', 'family', 'Wikipedia, "Audianism"', 'Fourth-century rigorist sect reading the image of God literally and keeping Quartodeciman practice; an early ascetic schism.', 'https://en.wikipedia.org/wiki/Audianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_029' AND field_name = 'family' AND citation_text = 'Wikipedia, "Audianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_030', 'family', 'Wikipedia, "Euchites"', 'The Praying Ones, ascetics rejecting sacraments and hierarchy for ceaseless prayer; an early ascetic movement.', 'https://en.wikipedia.org/wiki/Euchites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_030' AND field_name = 'family' AND citation_text = 'Wikipedia, "Euchites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_031', 'family', 'Wikipedia, "Christianity as the Roman state religion"', 'The imperial church after Nicaea affirming the Nicene Creed and the five patriarchates; the Nicene and imperial church itself.', 'https://en.wikipedia.org/wiki/Christianity_as_the_Roman_state_religion', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_031' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christianity as the Roman state religion"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_032', 'family', 'Wikipedia, "Catholic Church"', 'The church in full communion with the Bishop of Rome, worshipping in the Latin Rite; the Latin-rite Catholic body itself.', 'https://en.wikipedia.org/wiki/Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_032' AND field_name = 'family' AND citation_text = 'Wikipedia, "Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_033', 'family', 'Wikipedia, "Maronite Church"', 'West Syriac-rite patriarchate of Mount Lebanon in full communion with Rome; an Eastern Catholic church.', 'https://en.wikipedia.org/wiki/Maronite_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_033' AND field_name = 'family' AND citation_text = 'Wikipedia, "Maronite Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_034', 'family', 'Wikipedia, "Syro-Malabar Church"', 'St Thomas Christian church of Kerala in full communion with Rome; an East Syriac Eastern Catholic church.', 'https://en.wikipedia.org/wiki/Syro-Malabar_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_034' AND field_name = 'family' AND citation_text = 'Wikipedia, "Syro-Malabar Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_035', 'family', 'Wikipedia, "Ukrainian Greek Catholic Church"', 'Byzantine-rite Ukrainian church in full communion with Rome since the Union of Brest; an Eastern Catholic church.', 'https://en.wikipedia.org/wiki/Ukrainian_Greek_Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_035' AND field_name = 'family' AND citation_text = 'Wikipedia, "Ukrainian Greek Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_036', 'family', 'Wikipedia, "Chaldean Catholic Church"', 'East Syriac church descended from the Church of the East, in communion with Rome since 1552; an Eastern Catholic church.', 'https://en.wikipedia.org/wiki/Chaldean_Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_036' AND field_name = 'family' AND citation_text = 'Wikipedia, "Chaldean Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_037', 'family', 'Wikipedia, "Melkite Greek Catholic Church"', 'Byzantine-rite Melkite church of Antioch in full communion with Rome since 1724; an Eastern Catholic church.', 'https://en.wikipedia.org/wiki/Melkite_Greek_Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_037' AND field_name = 'family' AND citation_text = 'Wikipedia, "Melkite Greek Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_038', 'family', 'Wikipedia, "Benedictines"', 'Contemplative monastic order following the Rule of Saint Benedict; a religious order within the Latin-rite Catholic Church.', 'https://en.wikipedia.org/wiki/Benedictines', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_038' AND field_name = 'family' AND citation_text = 'Wikipedia, "Benedictines"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_039', 'family', 'Wikipedia, "Carthusians"', 'Enclosed contemplative order founded by Bruno of Cologne; a religious order within the Latin-rite Catholic Church.', 'https://en.wikipedia.org/wiki/Carthusians', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_039' AND field_name = 'family' AND citation_text = 'Wikipedia, "Carthusians"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_040', 'family', 'Wikipedia, "Cistercians"', 'Reformed Benedictine monastic family founded at Citeaux; a religious order within the Latin-rite Catholic Church.', 'https://en.wikipedia.org/wiki/Cistercians', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_040' AND field_name = 'family' AND citation_text = 'Wikipedia, "Cistercians"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_045', 'family', 'Wikipedia, "Knights Templar"', 'Catholic military-religious order founded around 1119 to protect Holy Land pilgrims; a Latin-rite Catholic order.', 'https://en.wikipedia.org/wiki/Knights_Templar', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_045' AND field_name = 'family' AND citation_text = 'Wikipedia, "Knights Templar"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_046', 'family', 'Wikipedia, "Jansenism"', 'Catholic reform movement on original sin, grace and predestination inspired by Jansen''s Augustinus; a movement inside the Latin church.', 'https://en.wikipedia.org/wiki/Jansenism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_046' AND field_name = 'family' AND citation_text = 'Wikipedia, "Jansenism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_047', 'family', 'Wikipedia, "Old Catholic Church"', 'Union of Utrecht congregations rejecting papal primacy while keeping Catholic worship and episcopal order; independent Catholic churches outside Rome.', 'https://en.wikipedia.org/wiki/Old_Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_047' AND field_name = 'family' AND citation_text = 'Wikipedia, "Old Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_048', 'family', 'Wikipedia, "Polish National Catholic Church"', 'Polish-American independent Catholic church keeping apostolic succession and Catholic worship outside Rome''s communion; an independent Catholic church.', 'https://en.wikipedia.org/wiki/Polish_National_Catholic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_048' AND field_name = 'family' AND citation_text = 'Wikipedia, "Polish National Catholic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_068', 'family', 'Wikipedia, "Eastern Orthodox Church"', 'Communion of autocephalous Byzantine-rite churches accepting the seven ecumenical councils; the Eastern Orthodox Church itself.', 'https://en.wikipedia.org/wiki/Eastern_Orthodox_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_068' AND field_name = 'family' AND citation_text = 'Wikipedia, "Eastern Orthodox Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_081', 'family', 'Wikipedia, "Waldensians"', 'Lay poverty and preaching movement of Peter Waldo; the oldest surviving proto-Reformation medieval dissenting movement.', 'https://en.wikipedia.org/wiki/Waldensians', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_081' AND field_name = 'family' AND citation_text = 'Wikipedia, "Waldensians"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_082', 'family', 'Wikipedia, "Lollardy"', 'English followers of John Wycliffe rejecting transubstantiation and clerical privilege; a proto-Reformation medieval dissenting movement.', 'https://en.wikipedia.org/wiki/Lollardy', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_082' AND field_name = 'family' AND citation_text = 'Wikipedia, "Lollardy"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_083', 'family', 'Wikipedia, "Peter of Bruys"', 'Anti-clerical movement of Peter of Bruys rejecting infant baptism, church buildings and veneration of the cross; a proto-Reformation dissenting movement.', 'https://en.wikipedia.org/wiki/Peter_of_Bruys', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_083' AND field_name = 'family' AND citation_text = 'Wikipedia, "Peter of Bruys"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_084', 'family', 'Wikipedia, "Arnold of Brescia"', 'Reform movement of Arnold of Brescia demanding apostolic poverty and clerical renunciation of wealth; a proto-Reformation medieval dissenting movement.', 'https://en.wikipedia.org/wiki/Arnold_of_Brescia', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_084' AND field_name = 'family' AND citation_text = 'Wikipedia, "Arnold of Brescia"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_086', 'family', 'Wikipedia, "Taborites"', 'Militant apocalyptic Hussite wing building a communal Taborite society in Bohemia; a proto-Reformation medieval dissenting movement.', 'https://en.wikipedia.org/wiki/Taborites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_086' AND field_name = 'family' AND citation_text = 'Wikipedia, "Taborites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_092', 'family', 'Wikipedia, "Strigolniki"', 'Fourteenth-century Russian dissenters rejecting simoniacal hierarchy and priestly confession; a Russian Spiritual Christian sectarian movement.', 'https://en.wikipedia.org/wiki/Strigolniki', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_092' AND field_name = 'family' AND citation_text = 'Wikipedia, "Strigolniki"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_093', 'family', 'Wikipedia, "Heresy of the Judaizers"', 'Fifteenth-century Russian movement denying the Trinity, rejecting icons and keeping Old Testament law; a Russian sectarian movement.', 'https://en.wikipedia.org/wiki/Heresy_of_the_Judaizers', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_093' AND field_name = 'family' AND citation_text = 'Wikipedia, "Heresy of the Judaizers"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_096', 'family', 'Wikipedia, "Lutheranism"', 'The Lutheran state churches of Germany and Scandinavia; bodies of the original Protestant Reformation itself.', 'https://en.wikipedia.org/wiki/Lutheranism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_096' AND field_name = 'family' AND citation_text = 'Wikipedia, "Lutheranism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_097', 'family', 'Wikipedia, "Gnesio-Lutherans"', 'Strict Lutheran party after Luther''s death opposing Adiaphora concessions and Philippist compromises; a Lutheran confessional movement.', 'https://en.wikipedia.org/wiki/Gnesio-Lutherans', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_097' AND field_name = 'family' AND citation_text = 'Wikipedia, "Gnesio-Lutherans"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_098', 'family', 'Wikipedia, "Philippists"', 'Followers of Melanchthon stressing human cooperation and conciliation in the Lutheran controversies; a Lutheran party.', 'https://en.wikipedia.org/wiki/Philippists', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_098' AND field_name = 'family' AND citation_text = 'Wikipedia, "Philippists"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_099', 'family', 'Wikipedia, "Pietism"', 'Renewal movement reacting to dead orthodoxy, stressing conversion, small-group Bible study and activism; a movement within Lutheranism.', 'https://en.wikipedia.org/wiki/Pietism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_099' AND field_name = 'family' AND citation_text = 'Wikipedia, "Pietism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_100', 'family', 'Wikipedia, "Laestadianism"', 'Lapland revival started by Lars Levi Laestadius, stressing confession and moral rigor; a Lutheran revival movement.', 'https://en.wikipedia.org/wiki/Laestadianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_100' AND field_name = 'family' AND citation_text = 'Wikipedia, "Laestadianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_101', 'family', 'Wikipedia, "Old Lutherans"', 'Prussian Lutherans resisting the forced 1830s Union and keeping the Book of Concord; a Lutheran confessional body.', 'https://en.wikipedia.org/wiki/Old_Lutherans', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_101' AND field_name = 'family' AND citation_text = 'Wikipedia, "Old Lutherans"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_102', 'family', 'Wikipedia, "Lutheran Church – Missouri Synod"', 'Confessional US Lutheran synod accepting the Book of Concord and an inerrant Bible; a Lutheran denomination.', 'https://en.wikipedia.org/wiki/Lutheran_Church_%E2%80%93_Missouri_Synod', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_102' AND field_name = 'family' AND citation_text = 'Wikipedia, "Lutheran Church – Missouri Synod"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_103', 'family', 'Wikipedia, "Wisconsin Evangelical Lutheran Synod"', 'Conservative Wisconsin Lutheran synod of German immigrant stock, strict on doctrine and fellowship; a Lutheran denomination.', 'https://en.wikipedia.org/wiki/Wisconsin_Evangelical_Lutheran_Synod', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_103' AND field_name = 'family' AND citation_text = 'Wikipedia, "Wisconsin Evangelical Lutheran Synod"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_105', 'family', 'Wikipedia, "Evangelical Lutheran Church in America"', 'Mainline US Lutheran body formed by the 1988 merger of three predecessors; a mainline Lutheran denomination.', 'https://en.wikipedia.org/wiki/Evangelical_Lutheran_Church_in_America', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_105' AND field_name = 'family' AND citation_text = 'Wikipedia, "Evangelical Lutheran Church in America"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_106', 'family', 'Wikipedia, "Continental Reformed Protestantism"', 'Reformed state churches shaped by the Swiss, German and Dutch Reformations; the Continental Reformed churches themselves.', 'https://en.wikipedia.org/wiki/Continental_Reformed_Protestantism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_106' AND field_name = 'family' AND citation_text = 'Wikipedia, "Continental Reformed Protestantism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_108', 'family', 'Wikipedia, "Huguenots"', 'Historic French Reformed Protestant churches, governed by elders and synods and shaped by persecution; a Reformed church.', 'https://en.wikipedia.org/wiki/Huguenots', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_108' AND field_name = 'family' AND citation_text = 'Wikipedia, "Huguenots"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_109', 'family', 'Wikipedia, "Remonstrants"', 'Arminian party founded in 1610 within the Dutch Reformed church, stressing free will and universal grace; a Reformed movement.', 'https://en.wikipedia.org/wiki/Remonstrants', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_109' AND field_name = 'family' AND citation_text = 'Wikipedia, "Remonstrants"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_110', 'family', 'Wikipedia, "Reformed Church in Hungary"', 'Hungarian Reformed church shaped by the Debrecen synod and the Reformed confessions, closely tied to Magyar identity; a Reformed church.', 'https://en.wikipedia.org/wiki/Reformed_Church_in_Hungary', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_110' AND field_name = 'family' AND citation_text = 'Wikipedia, "Reformed Church in Hungary"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_111', 'family', 'Wikipedia, "Free Church of Scotland (1843–1900)"', 'Scottish Presbyterian church formed in the 1843 Disruption over patronage, known for unaccompanied psalmody; a Reformed church.', 'https://en.wikipedia.org/wiki/Free_Church_of_Scotland_(1843%E2%80%931900)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_111' AND field_name = 'family' AND citation_text = 'Wikipedia, "Free Church of Scotland (1843–1900)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_112', 'family', 'Wikipedia, "Netherlands Reformed Congregations"', 'Strict Dutch Reformed federation of 1907 stressing conversion and separation from secular culture; a Reformed denomination.', 'https://en.wikipedia.org/wiki/Netherlands_Reformed_Congregations', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_112' AND field_name = 'family' AND citation_text = 'Wikipedia, "Netherlands Reformed Congregations"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_113', 'family', 'Wikipedia, "Presbyterian Church (USA)"', 'Mainline US Presbyterian denomination formed by reunion of Northern and Southern branches; a Reformed church.', 'https://en.wikipedia.org/wiki/Presbyterian_Church_(USA)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_113' AND field_name = 'family' AND citation_text = 'Wikipedia, "Presbyterian Church (USA)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_114', 'family', 'Wikipedia, "Presbyterian Church in America"', 'Conservative US Presbyterian body founded by conservative elders leaving the mainline Southern church; a Reformed church.', 'https://en.wikipedia.org/wiki/Presbyterian_Church_in_America', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_114' AND field_name = 'family' AND citation_text = 'Wikipedia, "Presbyterian Church in America"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_115', 'family', 'Wikipedia, "Bible Presbyterian Church"', 'American Presbyterian body founded by Carl McIntire after leaving the OPC; a Reformed, separatist denomination.', 'https://en.wikipedia.org/wiki/Bible_Presbyterian_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_115' AND field_name = 'family' AND citation_text = 'Wikipedia, "Bible Presbyterian Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_116', 'family', 'Wikipedia, "Puritans"', 'English Reformed Protestants seeking to purify the Church of England of Catholic ceremonies; a Reformed, later Congregationalist movement.', 'https://en.wikipedia.org/wiki/Puritans', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_116' AND field_name = 'family' AND citation_text = 'Wikipedia, "Puritans"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_117', 'family', 'Wikipedia, "Congregationalism"', 'Reformed churches with independent congregational polity under the Savoy Declaration; the Congregationalist branch of the Reformed tradition.', 'https://en.wikipedia.org/wiki/Congregationalism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_117' AND field_name = 'family' AND citation_text = 'Wikipedia, "Congregationalism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_118', 'family', 'Wikipedia, "Unitarianism"', 'Antitrinitarian churches emerging from English Presbyterians and New England Congregationalists rejecting the Trinity; a Unitarian body.', 'https://en.wikipedia.org/wiki/Unitarianism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_118' AND field_name = 'family' AND citation_text = 'Wikipedia, "Unitarianism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_119', 'family', 'Wikipedia, "Christian universalism"', 'American churches teaching universal salvation, arising from Calvinist and Baptist reactions to limited atonement; a Universalist church.', 'https://en.wikipedia.org/wiki/Christian_universalism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_119' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christian universalism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_120', 'family', 'Wikipedia, "Unitarian Universalism"', 'Merged Unitarian and Universalist body, now non-creedal and drawing on many faiths; a Unitarian Universalist church.', 'https://en.wikipedia.org/wiki/Unitarian_Universalism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_120' AND field_name = 'family' AND citation_text = 'Wikipedia, "Unitarian Universalism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_121', 'family', 'Wikipedia, "Church of England"', 'England''s established church, governed by bishops and synods and shaped by the Book of Common Prayer; an Anglican church.', 'https://en.wikipedia.org/wiki/Church_of_England', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_121' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church of England"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_122', 'family', 'Wikipedia, "Nonjuring schism"', 'Traditionalist Anglicans refusing allegiance to William III and Mary in 1689; a separate Anglican body outside state control.', 'https://en.wikipedia.org/wiki/Nonjuring_schism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_122' AND field_name = 'family' AND citation_text = 'Wikipedia, "Nonjuring schism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_123', 'family', 'Wikipedia, "Scottish Episcopal Church"', 'Scottish Anglican church with a liturgical, Spirit-centred theology, suppressed after refusing allegiance to William and Mary; an Anglican church.', 'https://en.wikipedia.org/wiki/Scottish_Episcopal_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_123' AND field_name = 'family' AND citation_text = 'Wikipedia, "Scottish Episcopal Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_124', 'family', 'Wikipedia, "Oxford Movement"', 'Nineteenth-century high-church movement in the Church of England stressing continuity with the early Church; an Anglican movement.', 'https://en.wikipedia.org/wiki/Oxford_Movement', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_124' AND field_name = 'family' AND citation_text = 'Wikipedia, "Oxford Movement"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_126', 'family', 'Wikipedia, "Continuing Anglican movement"', 'Anglican churches separating from the Anglican Communion over women''s ordination and liturgy; a continuing Anglican body.', 'https://en.wikipedia.org/wiki/Continuing_Anglican_movement', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_126' AND field_name = 'family' AND citation_text = 'Wikipedia, "Continuing Anglican movement"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_128', 'family', 'Wikipedia, "Episcopal Church (United States)"', 'Main US Anglican body shaped by the Book of Common Prayer, with progressive social witness; an Anglican church.', 'https://en.wikipedia.org/wiki/Episcopal_Church_(United_States)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_128' AND field_name = 'family' AND citation_text = 'Wikipedia, "Episcopal Church (United States)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_129', 'family', 'Wikipedia, "Mar Thoma Syrian Church"', 'Kerala St Thomas Christian church renewed by a nineteenth-century reformation, keeping the West Syriac Rite; the Mar Thoma Syrian Church itself.', 'https://en.wikipedia.org/wiki/Mar_Thoma_Syrian_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_129' AND field_name = 'family' AND citation_text = 'Wikipedia, "Mar Thoma Syrian Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_130', 'family', 'Wikipedia, "Swiss Brethren"', 'The first Anabaptist group, baptising believers in Zurich in 1525 and issuing the Schleitheim Confession; an Anabaptist movement.', 'https://en.wikipedia.org/wiki/Swiss_Brethren', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_130' AND field_name = 'family' AND citation_text = 'Wikipedia, "Swiss Brethren"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_131', 'family', 'Wikipedia, "Mennonites"', 'Anabaptist churches shaped by Menno Simons, known for pacifism and believers'' baptism; a historic peace church.', 'https://en.wikipedia.org/wiki/Mennonites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_131' AND field_name = 'family' AND citation_text = 'Wikipedia, "Mennonites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_132', 'family', 'Wikipedia, "Hutterites"', 'Radical Anabaptist communities holding goods in common and living in secluded agricultural Bruderhofs; an Anabaptist church.', 'https://en.wikipedia.org/wiki/Hutterites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_132' AND field_name = 'family' AND citation_text = 'Wikipedia, "Hutterites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_134', 'family', 'Wikipedia, "Amish"', 'Swiss Anabaptist group following Jakob Ammann''s discipline of 1693, practising shunning and plain living; an Anabaptist church.', 'https://en.wikipedia.org/wiki/Amish', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_134' AND field_name = 'family' AND citation_text = 'Wikipedia, "Amish"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_136', 'family', 'Wikipedia, "Brethren in Christ Church"', 'Pennsylvania revivalist church uniting Mennonite Anabaptist and Wesleyan holiness emphases; a Brethren in Christ body.', 'https://en.wikipedia.org/wiki/Brethren_in_Christ_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_136' AND field_name = 'family' AND citation_text = 'Wikipedia, "Brethren in Christ Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_137', 'family', 'Wikipedia, "Schwarzenau Brethren"', 'German Pietist-Anabaptist movement founded in 1708 practising threefold baptism and the Love Feast; a Brethren body.', 'https://en.wikipedia.org/wiki/Schwarzenau_Brethren', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_137' AND field_name = 'family' AND citation_text = 'Wikipedia, "Schwarzenau Brethren"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_138', 'family', 'Wikipedia, "Bruderhof Communities"', 'Communal Anabaptist-inspired movement founded in Germany in 1920 by Eberhard Arnold, holding goods in common and pacifism; a Bruderhof community.', 'https://en.wikipedia.org/wiki/Bruderhof_Communities', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_138' AND field_name = 'family' AND citation_text = 'Wikipedia, "Bruderhof Communities"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_140', 'family', 'Wikipedia, "Reformed Baptists"', 'Calvinistic Baptists arising among English Puritan separatists in the 1630s, producing the 1689 London Confession; a Baptist church.', 'https://en.wikipedia.org/wiki/Reformed_Baptists', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_140' AND field_name = 'family' AND citation_text = 'Wikipedia, "Reformed Baptists"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_143', 'family', 'Wikipedia, "Primitive Baptists"', 'Conservative predestinarian Baptists rejecting mission boards, Sunday schools and instruments as unbiblical innovations; a Baptist church.', 'https://en.wikipedia.org/wiki/Primitive_Baptists', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_143' AND field_name = 'family' AND citation_text = 'Wikipedia, "Primitive Baptists"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_144', 'family', 'Wikipedia, "Southern Baptist Convention"', 'Largest US Baptist denomination, formed in 1845 by Southern Baptists over slaveholding missionaries; a Baptist church.', 'https://en.wikipedia.org/wiki/Southern_Baptist_Convention', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_144' AND field_name = 'family' AND citation_text = 'Wikipedia, "Southern Baptist Convention"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_145', 'family', 'Wikipedia, "Landmarkism"', 'Baptist movement holding Baptist churches alone to be Christ''s true church in unbroken succession; a Baptist church.', 'https://en.wikipedia.org/wiki/Landmarkism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_145' AND field_name = 'family' AND citation_text = 'Wikipedia, "Landmarkism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_148', 'family', 'Wikipedia, "Independent Baptist"', 'Loose network of separatist independent Baptist churches, typically King James Only and anti-ecumenical; a Baptist church.', 'https://en.wikipedia.org/wiki/Independent_Baptist', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_148' AND field_name = 'family' AND citation_text = 'Wikipedia, "Independent Baptist"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_149', 'family', 'Wikipedia, "Nagaland Baptist Church Council"', 'Baptist movement among the Naga people of northeast India, rooted in American missionary work; a Baptist church.', 'https://en.wikipedia.org/wiki/Nagaland_Baptist_Church_Council', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_149' AND field_name = 'family' AND citation_text = 'Wikipedia, "Nagaland Baptist Church Council"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_150', 'family', 'Wikipedia, "Spiritual Baptist"', 'Afro-Caribbean religion combining Baptist structure with African traditions, mourning and spirit possession; the Spiritual Baptist faith.', 'https://en.wikipedia.org/wiki/Spiritual_Baptist', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_150' AND field_name = 'family' AND citation_text = 'Wikipedia, "Spiritual Baptist"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_151', 'family', 'Wikipedia, "Westboro Baptist Church"', 'Small independent Primitive Baptist congregation founded by Fred Phelps in 1955, shunning other Baptist bodies; a Baptist church.', 'https://en.wikipedia.org/wiki/Westboro_Baptist_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_151' AND field_name = 'family' AND citation_text = 'Wikipedia, "Westboro Baptist Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_152', 'family', 'Wikipedia, "Methodist Church of Great Britain"', 'British Methodist denomination descended from John Wesley''s revival, governed by its Conference rather than bishops; a Methodist church.', 'https://en.wikipedia.org/wiki/Methodist_Church_of_Great_Britain', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_152' AND field_name = 'family' AND citation_text = 'Wikipedia, "Methodist Church of Great Britain"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_153', 'family', 'Wikipedia, "United Methodist Church"', 'Largest US Methodist denomination, formed in 1968 by merger and theologically diverse; a Methodist church.', 'https://en.wikipedia.org/wiki/United_Methodist_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_153' AND field_name = 'family' AND citation_text = 'Wikipedia, "United Methodist Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_154', 'family', 'Wikipedia, "African Methodist Episcopal Church"', 'African American Methodist denomination founded in 1816 after racist discrimination in Philadelphia, keeping Wesleyan doctrine; a Methodist church.', 'https://en.wikipedia.org/wiki/African_Methodist_Episcopal_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_154' AND field_name = 'family' AND citation_text = 'Wikipedia, "African Methodist Episcopal Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_155', 'family', 'Wikipedia, "Free Methodist Church"', 'Methodist denomination founded in 1860, opposing slavery, secret societies and rented pews; a Wesleyan-Holiness church.', 'https://en.wikipedia.org/wiki/Free_Methodist_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_155' AND field_name = 'family' AND citation_text = 'Wikipedia, "Free Methodist Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_156', 'family', 'Wikipedia, "Presbyterian Church of Wales"', 'Welsh Presbyterian church born of the Calvinistic Methodist revival, blending Reformed doctrine with Methodist warmth; a Reformed church.', 'https://en.wikipedia.org/wiki/Presbyterian_Church_of_Wales', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_156' AND field_name = 'family' AND citation_text = 'Wikipedia, "Presbyterian Church of Wales"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_157', 'family', 'Wikipedia, "Salvation Army"', 'Wesleyan-Holiness church founded in London in 1865 and organised as an army, practising no sacraments; a Methodist holiness body.', 'https://en.wikipedia.org/wiki/Salvation_Army', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_157' AND field_name = 'family' AND citation_text = 'Wikipedia, "Salvation Army"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_158', 'family', 'Wikipedia, "Church of the Nazarene"', 'Wesleyan-Holiness denomination formed in 1908 to preserve Methodism''s teaching on entire sanctification; a Methodist holiness church.', 'https://en.wikipedia.org/wiki/Church_of_the_Nazarene', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_158' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church of the Nazarene"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_159', 'family', 'Wikipedia, "Global Methodist Church"', 'Wesleyan-Methodist denomination launched in 2022 by congregations leaving the United Methodist Church; a Methodist church.', 'https://en.wikipedia.org/wiki/Global_Methodist_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_159' AND field_name = 'family' AND citation_text = 'Wikipedia, "Global Methodist Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_160', 'family', 'Wikipedia, "Church of God (Cleveland, Tennessee)"', 'Holiness-Pentecostal denomination founded in 1886, teaching sanctification and Spirit baptism evidenced by tongues; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Church_of_God_(Cleveland,_Tennessee)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_160' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church of God (Cleveland, Tennessee)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_161', 'family', 'Wikipedia, "Church of God in Christ"', 'Largest African American Pentecostal church, founded in 1897 and known for its Holy Convocation; a Pentecostal denomination.', 'https://en.wikipedia.org/wiki/Church_of_God_in_Christ', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_161' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church of God in Christ"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_162', 'family', 'Wikipedia, "International Pentecostal Holiness Church"', 'Pentecostal denomination formed in 1911 by merging Southern holiness churches, teaching Spirit baptism evidenced by tongues; a Pentecostal church.', 'https://en.wikipedia.org/wiki/International_Pentecostal_Holiness_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_162' AND field_name = 'family' AND citation_text = 'Wikipedia, "International Pentecostal Holiness Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_163', 'family', 'Wikipedia, "Apostolic Faith Church"', 'Holiness Pentecostal church founded in Portland in 1907 by Azusa worker Florence Crawford; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Apostolic_Faith_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_163' AND field_name = 'family' AND citation_text = 'Wikipedia, "Apostolic Faith Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_164', 'family', 'Wikipedia, "Foursquare Church"', 'Pentecostal denomination founded in Los Angeles in 1923 by evangelist Aimee Semple McPherson; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Foursquare_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_164' AND field_name = 'family' AND citation_text = 'Wikipedia, "Foursquare Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_165', 'family', 'Wikipedia, "United Pentecostal Church International"', 'Largest Oneness Pentecostal church, formed in 1945, baptising only in Jesus'' name; an Oneness Pentecostal body.', 'https://en.wikipedia.org/wiki/United_Pentecostal_Church_International', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_165' AND field_name = 'family' AND citation_text = 'Wikipedia, "United Pentecostal Church International"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_166', 'family', 'Wikipedia, "Pentecostal Assemblies of the World"', 'Oneness Pentecostal organisation rooted in the Azusa Street Revival with a history of interracial ministry; an Oneness Pentecostal church.', 'https://en.wikipedia.org/wiki/Pentecostal_Assemblies_of_the_World', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_166' AND field_name = 'family' AND citation_text = 'Wikipedia, "Pentecostal Assemblies of the World"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_167', 'family', 'Wikipedia, "Assemblies of God"', 'World''s largest Pentecostal fellowship, formed in 1914, teaching gradual spiritual growth rather than a second crisis; a Pentecostal denomination.', 'https://en.wikipedia.org/wiki/Assemblies_of_God', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_167' AND field_name = 'family' AND citation_text = 'Wikipedia, "Assemblies of God"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_168', 'family', 'Wikipedia, "Apostolic Church (1916 denomination)"', 'Pentecostal movement grown from the 1904 Welsh Revival, organised in 1916 with apostles and prophets; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Apostolic_Church_(1916_denomination)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_168' AND field_name = 'family' AND citation_text = 'Wikipedia, "Apostolic Church (1916 denomination)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_171', 'family', 'Wikipedia, "Universal Church of the Kingdom of God"', 'Brazilian Pentecostal church founded in 1977, known for prosperity teaching and media ownership; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Universal_Church_of_the_Kingdom_of_God', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_171' AND field_name = 'family' AND citation_text = 'Wikipedia, "Universal Church of the Kingdom of God"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_172', 'family', 'Wikipedia, "Redeemed Christian Church of God"', 'Nigerian Pentecostal church founded in 1952, known for its Holy Ghost Service and rapid global expansion; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Redeemed_Christian_Church_of_God', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_172' AND field_name = 'family' AND citation_text = 'Wikipedia, "Redeemed Christian Church of God"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_173', 'family', 'Wikipedia, "Living Faith Church Worldwide"', 'Nigerian Pentecostal megachurch founded in 1983, also called Winners'' Chapel, emphasizing prosperity teaching; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Living_Faith_Church_Worldwide', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_173' AND field_name = 'family' AND citation_text = 'Wikipedia, "Living Faith Church Worldwide"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_174', 'family', 'Wikipedia, "Word of Life (Sweden)"', 'Swedish Word of Faith church founded in 1983 in Uppsala, teaching positive confession and prosperity; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Word_of_Life_(Sweden)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_174' AND field_name = 'family' AND citation_text = 'Wikipedia, "Word of Life (Sweden)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_175', 'family', 'Wikipedia, "Hillsong Church"', 'Australian Pentecostal megachurch founded in 1983, known for influential contemporary worship music and global campuses; a Pentecostal church.', 'https://en.wikipedia.org/wiki/Hillsong_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_175' AND field_name = 'family' AND citation_text = 'Wikipedia, "Hillsong Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_176', 'family', 'Wikipedia, "Zion Christian Church"', 'South African independent church founded in 1924 by Engenas Lekganyane, stressing healing and prophecy; an African Independent church.', 'https://en.wikipedia.org/wiki/Zion_Christian_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_176' AND field_name = 'family' AND citation_text = 'Wikipedia, "Zion Christian Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_177', 'family', 'Wikipedia, "Kimbanguism"', 'Congo church founded by Simon Kimbangu in 1921, revering him as a special envoy; an African Independent church.', 'https://en.wikipedia.org/wiki/Kimbanguism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_177' AND field_name = 'family' AND citation_text = 'Wikipedia, "Kimbanguism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_178', 'family', 'Wikipedia, "Snake handling in Christianity"', 'Appalachian Pentecostal churches handling venomous snakes and poison as literal signs of faith; a Pentecostal healing movement.', 'https://en.wikipedia.org/wiki/Snake_handling_in_Christianity', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_178' AND field_name = 'family' AND citation_text = 'Wikipedia, "Snake handling in Christianity"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_180', 'family', 'Wikipedia, "Churches of Christ"', 'Independent churches rejecting instrumental music and teaching baptismal regeneration, from the Stone-Campbell movement; a Restorationist church.', 'https://en.wikipedia.org/wiki/Churches_of_Christ', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_180' AND field_name = 'family' AND citation_text = 'Wikipedia, "Churches of Christ"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_181', 'family', 'Wikipedia, "International Churches of Christ"', 'Boston-rooted discipleship movement from the Churches of Christ, known for one-on-one mentoring and committed discipleship; a Restorationist church.', 'https://en.wikipedia.org/wiki/International_Churches_of_Christ', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_181' AND field_name = 'family' AND citation_text = 'Wikipedia, "International Churches of Christ"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_183', 'family', 'Wikipedia, "Christian churches and churches of Christ"', 'Conservative independent churches using instrumental music, separate from the Disciples of Christ; a Stone-Campbell Restorationist fellowship.', 'https://en.wikipedia.org/wiki/Christian_churches_and_churches_of_Christ', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_183' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christian churches and churches of Christ"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_184', 'family', 'Wikipedia, "The Church of Jesus Christ of Latter-day Saints"', 'Largest Latter Day Saint church, founded in 1830 by Joseph Smith, accepting the Book of Mormon; a Latter-day Saints church.', 'https://en.wikipedia.org/wiki/The_Church_of_Jesus_Christ_of_Latter-day_Saints', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_184' AND field_name = 'family' AND citation_text = 'Wikipedia, "The Church of Jesus Christ of Latter-day Saints"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_186', 'family', 'Wikipedia, "Mormon fundamentalism"', 'Breakaway Latter Day Saint groups practising plural marriage and rejecting the church''s 1890 ban; a Latter-day Saints movement.', 'https://en.wikipedia.org/wiki/Mormon_fundamentalism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_186' AND field_name = 'family' AND citation_text = 'Wikipedia, "Mormon fundamentalism"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_187', 'family', 'Wikipedia, "Seventh-day Adventist Church"', 'Millerite-descended church observing the Saturday Sabbath, practising holistic health and holding Ellen White''s prophetic authority; a Seventh-day Adventist church.', 'https://en.wikipedia.org/wiki/Seventh-day_Adventist_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_187' AND field_name = 'family' AND citation_text = 'Wikipedia, "Seventh-day Adventist Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_188', 'family', 'Wikipedia, "Advent Christian Church"', 'Millerite branch rejecting Ellen White, teaching conditional immortality and Christ''s literal return; a Seventh-day Adventist body.', 'https://en.wikipedia.org/wiki/Advent_Christian_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_188' AND field_name = 'family' AND citation_text = 'Wikipedia, "Advent Christian Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_189', 'family', 'Wikipedia, "Church of God (Seventh Day)"', 'Sabbatarian Adventists rejecting Ellen White, keeping the Ten Commandments literally and denying the Trinity; a Seventh-day Adventist church.', 'https://en.wikipedia.org/wiki/Church_of_God_(Seventh_Day)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_189' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church of God (Seventh Day)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_190', 'family', 'Wikipedia, "Jehovah''s Witnesses"', 'Nontrinitarian millenarian group from the Bible Student movement, led by the Watch Tower Society; the Jehovah''s Witnesses themselves.', 'https://en.wikipedia.org/wiki/Jehovah%27s_Witnesses', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_190' AND field_name = 'family' AND citation_text = 'Wikipedia, "Jehovah''s Witnesses"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_191', 'family', 'Wikipedia, "Christadelphians"', 'Restorationist Unitarian pacifists rejecting the Devil''s personhood, teaching conditional immortality and abstaining from politics; the Christadelphian body itself.', 'https://en.wikipedia.org/wiki/Christadelphians', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_191' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christadelphians"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_195', 'family', 'Wikipedia, "Iglesia ni Cristo"', 'Philippine Christian new religious movement founded by Felix Manalo in 1913, teaching Manalo was God''s last messenger; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/Iglesia_ni_Cristo', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_195' AND field_name = 'family' AND citation_text = 'Wikipedia, "Iglesia ni Cristo"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_196', 'family', 'Wikipedia, "Exclusive Brethren"', 'Separatist Plymouth Brethren shaped by John Nelson Darby, restricting fellowship to their own assemblies; an Exclusive Brethren body.', 'https://en.wikipedia.org/wiki/Exclusive_Brethren', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_196' AND field_name = 'family' AND citation_text = 'Wikipedia, "Exclusive Brethren"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_197', 'family', 'Wikipedia, "Open Brethren"', 'Plymouth Brethren branch without formal clergy, emphasising the priesthood of all believers; the Open Brethren themselves.', 'https://en.wikipedia.org/wiki/Open_Brethren', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_197' AND field_name = 'family' AND citation_text = 'Wikipedia, "Open Brethren"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_198', 'family', 'Wikipedia, "New Apostolic Church"', 'Church split from the Catholic Apostolic Church, teaching restored apostles necessary for salvation; the New Apostolic Church itself.', 'https://en.wikipedia.org/wiki/New_Apostolic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_198' AND field_name = 'family' AND citation_text = 'Wikipedia, "New Apostolic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_199', 'family', 'Wikipedia, "Christ Community Church"', 'Zion, Illinois church founded by John Alexander Dowie in 1896, stressing healing and Christ''s return; a modern evangelical church.', 'https://en.wikipedia.org/wiki/Christ_Community_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_199' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christ Community Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_200', 'family', 'Wikipedia, "The Family International"', 'California Christian movement founded in 1968 by David Berg, once the Children of God; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/The_Family_International', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_200' AND field_name = 'family' AND citation_text = 'Wikipedia, "The Family International"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_201', 'family', 'Wikipedia, "Unification Church"', 'Korean new religious movement founded by Sun Myung Moon in 1954, teaching Moon completed Jesus'' mission; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/Unification_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_201' AND field_name = 'family' AND citation_text = 'Wikipedia, "Unification Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_202', 'family', 'Wikipedia, "La Luz del Mundo"', 'Mexican church founded in 1926, teaching it restores the early church through apostolic succession; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/La_Luz_del_Mundo', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_202' AND field_name = 'family' AND citation_text = 'Wikipedia, "La Luz del Mundo"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_203', 'family', 'Wikipedia, "Shincheonji Church of Jesus"', 'Korean new religious movement founded by Lee Man-hee in 1984, claiming unique Revelation interpretation; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/Shincheonji_Church_of_Jesus', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_203' AND field_name = 'family' AND citation_text = 'Wikipedia, "Shincheonji Church of Jesus"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_204', 'family', 'Wikipedia, "World Mission Society Church of God"', 'Korean church founded in 1964, teaching God the Mother and Ahn Sahng-hong as Christ returned; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/World_Mission_Society_Church_of_God', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_204' AND field_name = 'family' AND citation_text = 'Wikipedia, "World Mission Society Church of God"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_205', 'family', 'Wikipedia, "Brotherhood of the Cross and Star"', 'Nigerian new religious movement founded by Olumba Olumba Obu in 1956, teaching its founder personifies the Holy Spirit; an African Independent church.', 'https://en.wikipedia.org/wiki/Brotherhood_of_the_Cross_and_Star', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_205' AND field_name = 'family' AND citation_text = 'Wikipedia, "Brotherhood of the Cross and Star"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_207', 'family', 'Wikipedia, "Black Hebrew Israelites"', 'Diverse movement teaching African Americans are descendants of the ancient Israelites, ranging from Christian congregations to separatist groups; an Israelite identity movement.', 'https://en.wikipedia.org/wiki/Black_Hebrew_Israelites', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_207' AND field_name = 'family' AND citation_text = 'Wikipedia, "Black Hebrew Israelites"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_209', 'family', 'Wikipedia, "The Way International"', 'Nontrinitarian biblical research ministry emphasising the Aramaic New Testament and rejecting the Trinity; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/The_Way_International', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_209' AND field_name = 'family' AND citation_text = 'Wikipedia, "The Way International"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_210', 'family', 'Wikipedia, "Emerging church"', 'Loose late twentieth-century movement adapting faith to postmodern culture with storytelling and social justice; a progressive post-evangelical movement.', 'https://en.wikipedia.org/wiki/Emerging_church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_210' AND field_name = 'family' AND citation_text = 'Wikipedia, "Emerging church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_211', 'family', 'Wikipedia, "Lectorium Rosicrucianum"', 'Gnostic school founded in the Netherlands in 1935 blending Christian mysticism with Rosicrucianism; a modern esoteric movement.', 'https://en.wikipedia.org/wiki/Lectorium_Rosicrucianum', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_211' AND field_name = 'family' AND citation_text = 'Wikipedia, "Lectorium Rosicrucianum"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_212', 'family', 'Wikipedia, "Self-Realization Fellowship"', 'Hindu-based Kriya Yoga movement of Paramahansa Yogananda revering Jesus and Krishna; a modern New Thought movement.', 'https://en.wikipedia.org/wiki/Self-Realization_Fellowship', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_212' AND field_name = 'family' AND citation_text = 'Wikipedia, "Self-Realization Fellowship"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_213', 'family', 'Wikipedia, "Eastern Lightning"', 'Chinese new religious movement founded in 1991, teaching that Almighty God returned as a Chinese woman; a Christian-derived new religious movement.', 'https://en.wikipedia.org/wiki/Eastern_Lightning', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_213' AND field_name = 'family' AND citation_text = 'Wikipedia, "Eastern Lightning"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_214', 'family', 'Wikipedia, "Local churches (affiliation)"', 'Chinese-origin movement of one church per city under Watchman Nee and Witness Lee; a modern independent church.', 'https://en.wikipedia.org/wiki/Local_churches_%28affiliation%29', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_214' AND field_name = 'family' AND citation_text = 'Wikipedia, "Local churches (affiliation)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_215', 'family', 'Wikipedia, "Cherubim and Seraphim"', 'Nigerian Aladura church founded in Lagos in 1925, stressing white garments and healing prayer; an African Independent church.', 'https://en.wikipedia.org/wiki/Cherubim_and_Seraphim', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_215' AND field_name = 'family' AND citation_text = 'Wikipedia, "Cherubim and Seraphim"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_216', 'family', 'Wikipedia, "Christ Apostolic Church"', 'Nigerian Pentecostal church grown from the Aladura revival, stressing prayer mountains and healing; an African Independent church.', 'https://en.wikipedia.org/wiki/Christ_Apostolic_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_216' AND field_name = 'family' AND citation_text = 'Wikipedia, "Christ Apostolic Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_218', 'family', 'Wikipedia, "House church (China)"', 'Unregistered Chinese Protestant congregations meeting in homes outside the state Three-Self church; a modern independent evangelical movement.', 'https://en.wikipedia.org/wiki/House_church_(China)', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_218' AND field_name = 'family' AND citation_text = 'Wikipedia, "House church (China)"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_219', 'family', 'Wikipedia, "African Orthodox Church"', 'African Diaspora church founded in 1918 by George Alexander McGuire outside canonical Orthodox communion; an independent Orthodox church.', 'https://en.wikipedia.org/wiki/African_Orthodox_Church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_219' AND field_name = 'family' AND citation_text = 'Wikipedia, "African Orthodox Church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_223', 'family', 'Wikipedia, "Evangelical Friends Church International"', 'Programmed, evangelical branch of the Society of Friends emphasising Scripture, missions and pastoral ministry; a Quaker body.', 'https://en.wikipedia.org/wiki/Evangelical_Friends_Church_International', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_223' AND field_name = 'family' AND citation_text = 'Wikipedia, "Evangelical Friends Church International"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_224', 'family', 'Wikipedia, "Alliance World Fellowship"', 'Evangelical US denomination founded in 1887 for world missions, teaching the Fourfold Gospel; a modern evangelical denomination.', 'https://en.wikipedia.org/wiki/Alliance_World_Fellowship', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_224' AND field_name = 'family' AND citation_text = 'Wikipedia, "Alliance World Fellowship"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_225', 'family', 'Wikipedia, "Evangelical Free Church of America"', 'Evangelical denomination formed in 1950 by Swedish-American free churches, congregational and creed-light; a modern evangelical denomination.', 'https://en.wikipedia.org/wiki/Evangelical_Free_Church_of_America', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_225' AND field_name = 'family' AND citation_text = 'Wikipedia, "Evangelical Free Church of America"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_227', 'family', 'Wikipedia, "Bible church"', 'Independent congregations separating from mainline Protestant denominations during the Fundamentalist-Modernist controversy over biblical authority; a modern independent evangelical church.', 'https://en.wikipedia.org/wiki/Bible_church', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_227' AND field_name = 'family' AND citation_text = 'Wikipedia, "Bible church"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_228', 'family', 'Wikipedia, "Church Growth"', 'Church-growth approach pioneered by Willow Creek and Saddleback to attract unchurched visitors; a modern evangelical movement.', 'https://en.wikipedia.org/wiki/Church_Growth', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_228' AND field_name = 'family' AND citation_text = 'Wikipedia, "Church Growth"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_229', 'family', 'Wikipedia, "Progressive Christianity"', 'Postmodern theological movement born of liberal Christianity, stressing justice, ecology and non-literal doctrine; a progressive post-evangelical movement.', 'https://en.wikipedia.org/wiki/Progressive_Christianity', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_229' AND field_name = 'family' AND citation_text = 'Wikipedia, "Progressive Christianity"');

INSERT INTO source_refs (table_name, row_id, field_name, citation_text, description, url, retrieved_at, is_inferred, source_strength)
SELECT 'denominations', 'DENOM_230', 'family', 'Wikipedia, "Messianic Judaism"', 'Movement combining faith in Jesus as Messiah with Torah-keeping Jewish practice and identity; the Messianic Jewish movement.', 'https://en.wikipedia.org/wiki/Messianic_Judaism', '2026-12-26', 0, 'secondary'
WHERE NOT EXISTS (SELECT 1 FROM source_refs WHERE table_name = 'denominations' AND row_id = 'DENOM_230' AND field_name = 'family' AND citation_text = 'Wikipedia, "Messianic Judaism"');

