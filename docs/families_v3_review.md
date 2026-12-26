# Denomination Families v3 — source-based taxonomy (approved; migrated locally)

**Status:** reviewer-approved taxonomy (2026-12-25), migrated locally and verified the same day — masters, local D1, precomputed bundles and `seed.sql` now use the 47 families. Commit, remote D1 migration/seed and KV sync are separate remaining steps, not yet done.

**Date:** 2026-12-25 · **Branch:** `docs/data-authoring-rules` · **Scope:** 230 denominations, 47 proposed families (replaces 30).

Companion file: `docs/families_v3_mapping.csv` — one row per denomination with its old family, new family, confidence and note.

## 1. The rule this taxonomy follows

A **family is a historical lineage or recognised stream**, not a mathematical cluster of answer profiles and not a communion label.

- Members descend from a common founding movement, schism, council or revival; the family records that descent, not agreement on all 30 questions.
- Families may contain internal divergence (e.g. Roman Catholicism contains religious orders and Liberation Theology). Divergence is a *diagnostic*, never a merge/split criterion.
- Family membership is by lineage even when a body has left its parent's communion: SSPX stays in the Catholic stream; Old Believers stay in the Orthodox stream; this is recorded in the notes.
- Religious orders, theological currents and para-church movements take the family of the stream they arose in; they are not separate families unless they became a distinct church/tradition.
- A single-member family is allowed where a tradition is historically distinct (e.g. Church of the East, Jehovah's Witnesses). No family was merged just to raise its member count.

## 2. Headline numbers

- **47 families**, **230/230** denominations mapped exactly once.
- Family sizes: min 1, max 19; size distribution: 1 member(s) × 13, 2 member(s) × 4, 3 member(s) × 6, 4 member(s) × 3, 5 member(s) × 6, 6 member(s) × 1, 7 member(s) × 2, 8 member(s) × 4, 9 member(s) × 1, 10 member(s) × 2, 11 member(s) × 1, 12 member(s) × 1, 13 member(s) × 2, 19 member(s) × 1.
- **13 single-member families**: Nicene & Imperial Church (325-451), Church of the East (Assyrian), Celtic Christianity (Historic), Jehovah's Witnesses, Christadelphians, Christian Science, Swedenborgianism (New Church), New Apostolic Church, Messianic Judaism, Mar Thoma Syrian Church, Spiritual Baptists (Shouter Baptists), Shakers (United Society of Believers), Three-Self Patriotic Movement.
- Confidence after adjudication: **189 high** (direct lineage), **41 medium** (judgement call, recorded). 0 contested: the 11 previously contested items were decided by the reviewer-delegated author call; notes in §4 begin “Decided:”.
- Only 9 denominations keep a literally identical family name; the old clusters were redistributed throughout (§6).

## 3. Family catalogue

`Members` are counted; full names and old→new per-denomination mapping are in the CSV. Sources are family-level anchors; per-denomination source catalogues already live in `docs/evidence-packs/DENOM_xxx.md` §2.

### Apostolic & Patristic (FAM_101–FAM_107)

**FAM_101 · Apostolic & Pre-Nicene Christianity** — 4 members  
Parent stream: Root (1st c.) · Anchor: Apostolic missions c. 30-100; before Nicaea 325  
Definition: The apostolic and ante-Nicene Christian communities; the shared root of the later Catholic, Orthodox and Oriental traditions.  
Sources: Acts; Eusebius, Ecclesiastical History; ODCC 'Early Church'

**FAM_102 · Early Jewish Christianity** — 3 members  
Parent stream: FAM_101 (Jewish wing) · Anchor: 1st-2nd c.; Pella flight c. 66-70; Ebionites c. 70  
Definition: Jewish-believing Christian groups retaining Torah observance and often a lower Christology (Nazarenes, Ebionites, Elchasaites).  
Sources: Epiphanius, Panarion 29-30, 53; ODCC 'Ebionites'

**FAM_103 · Ancient Gnostic Sects** — 8 members  
Parent stream: FAM_101 (heterodox wing) · Anchor: 2nd c.; Valentinus c. 140; Sethians c. 150  
Definition: Ancient Christian Gnostic schools and libertine or ascetic sects claiming secret gnosis, aeons and emanations.  
Sources: Irenaeus, Against Heresies; Hippolytus, Refutation; Nag Hammadi; ODCC 'Gnosticism'

**FAM_104 · Early Nontrinitarian Movements** — 5 members  
Parent stream: FAM_101 · Anchor: c. 190 Theodotus; c. 215 Sabellius; 318 Arius  
Definition: Ante-Nicene and early Nicene movements denying the Trinity or Christ's full divinity: adoptionism, modalism, Arianism.  
Sources: ODCC 'Monarchianism', 'Arianism'; Athanasius

**FAM_105 · Early Schismatic, Rigorist & Ascetic Movements** — 8 members  
Parent stream: FAM_101 · Anchor: c. 156 Montanus; 251 Novatian; 311 Donatus  
Definition: Early separatist, rigorist, ascetic and calendar movements: Encratites, Montanists, Quartodecimans, Novatianists, Melitians, Donatists, Audians, Messalians.  
Sources: ODCC entries; Eusebius; Epiphanius

**FAM_106 · Dualist Churches (Marcionite-Cathar Lineage)** — 5 members  
Parent stream: Root · Anchor: 144 Marcion; c. 240 Mani; c. 650 Paulicians; c. 950 Bogomils; c. 1100 Cathars  
Definition: Dualist churches rejecting the creator God of the Old Testament; the historical chain Marcion -> Manichaeism -> Paulicians -> Bogomils -> Cathars.  
Sources: ODCC 'Cathars', 'Bogomils', 'Paulicians', 'Manichaeism'

**FAM_107 · Nicene & Imperial Church (325-451)** — 1 member  
Parent stream: FAM_101 · Anchor: 325 Nicaea; 380 Thessalonica; 431 Ephesus; 451 Chalcedon  
Definition: The imperial Nicene church of the Roman Empire before the Chalcedonian settlement; root of the Chalcedonian, non-Chalcedonian and Church of the East branches.  
Sources: ODCC 'Nicene Creed', 'Council of Chalcedon'

### Eastern Christianity (FAM_108–FAM_111)

**FAM_108 · Eastern Orthodox Churches** — 7 members  
Parent stream: FAM_107 (Chalcedonian East) · Anchor: 451 Chalcedon; 1054 Schism; 1666 Old Rite; 1924 old-calendar conflict  
Definition: Byzantine and Slavic Chalcedonian Eastern churches, including Old Rite, Old Calendarist and Byzantine movements.  
Sources: ODCC 'Orthodox Church'; Ware, The Orthodox Church

**FAM_109 · Oriental Orthodox Churches** — 5 members  
Parent stream: FAM_107 (Miaphysite) · Anchor: 451 Chalcedon rejected; 6th c. Syriac and Coptic; Armenian  
Definition: Non-Chalcedonian Miaphysite churches in communion: Coptic, Syriac, Armenian, Ethiopian, Malankara.  
Sources: ODCC 'Monophysitism'; church histories

**FAM_110 · Church of the East (Assyrian)** — 1 member  
Parent stream: FAM_107 (Persian church; rejected Ephesus 431) · Anchor: 410-424 Ctesiphon; 431 Ephesus; 1552 Chaldean split  
Definition: The Syriac Church of the East in Mesopotamia and its Indian branches.  
Sources: ODCC 'Church of the East', 'Nestorius'

**FAM_111 · Eastern Catholic Churches** — 5 members  
Parent stream: Eastern churches in union with Rome · Anchor: 1552 Chaldean; 1596 Brest; 1599 Diamper; 1724 Melkite  
Definition: Eastern-rite particular churches in full communion with Rome, formed by union movements from Eastern churches.  
Sources: ODCC 'Eastern Catholic Churches'; church histories

### Roman Catholicism & Western Medieval (FAM_112–FAM_116)

**FAM_112 · Roman Catholic Church (Latin Rite)** — 19 members  
Parent stream: FAM_107 (Western/Latin) · Anchor: Ancient; 1054; 1545-63 Trent; 1870 Vatican I  
Definition: The Latin-rite Catholic church in communion with Rome, including its religious orders and internal movements and theologies.  
Sources: ODCC 'Roman Catholicism'; council documents

**FAM_113 · Traditionalist Catholic Movements** — 3 members  
Parent stream: FAM_112 · Anchor: 1970 SSPX; 1978 Palmarian; 1988 Econe consecrations  
Definition: Post-Vatican II traditionalist Catholic bodies rejecting the Council's liturgical and theological reforms, including irregular and sedevacantist bodies.  
Sources: ODCC 'Society of St Pius X'; SSW/SSPX histories

**FAM_114 · Celtic Christianity (Historic)** — 1 member  
Parent stream: Western Latin Christianity · Anchor: 4th-7th c.; Synod of Whitby 664  
Definition: The historic Celtic churches of Ireland and Britain: distinct calendar, tonsure and monastic structure; assimilated to the Latin rite after Whitby.  
Sources: ODCC 'Celtic Church'; Bede, Ecclesiastical History

**FAM_115 · Independent Catholic & Orthodox Churches** — 6 members  
Parent stream: Dissident Latin/Orthodox episcopacies · Anchor: 1870 Utrecht; 1897 PNCC; 1902 Aglipayan; 1916 Liberal Catholic; 1921 African Orthodox; 1945 ICAB  
Definition: Independent episcopal churches of Catholic or Orthodox rite outside communion with Rome, Constantinople or the Oriental Orthodox.  
Sources: ODCC 'Old Catholics'; individual church histories

**FAM_116 · Proto-Reformation & Medieval Dissenters** — 10 members  
Parent stream: FAM_112 (Western dissent) · Anchor: 1173 Waldensians; c. 1380 Lollards; 1415 Utraquists; 1457 Unitas Fratrum  
Definition: Medieval Latin dissenting and reform movements before 1517: Waldensians, Lollards, Petrobrusians, Arnoldists, Hussites, Unitas Fratrum and radicals (Russian Strigolniki sit in FAM_117).  
Sources: ODCC 'Waldenses', 'Lollards', 'Hussites'; Lambert, Medieval Heresy

### Reformation & Protestant Traditions (FAM_117–FAM_130)

**FAM_117 · Russian Spiritual Christian & Sectarian Movements** — 5 members  
Parent stream: Russian Orthodox context (dissent) · Anchor: c. 1370 Strigolniki; 1471 Judaizers; 18th c. Doukhobors and Molokans; 1750s Subbotniks  
Definition: Russian sectarian movements outside the Orthodox Church: Strigolniki, Spiritual Christians (Doukhobors, Molokans), Subbotniks and Judaizers.  
Sources: ODCC 'Doukhobors', 'Molokans'; Russian religious history

**FAM_118 · Lutheranism** — 10 members  
Parent stream: FAM_116 -> Reformation · Anchor: 1517 Wittenberg; 1530 Augsburg Confession; 1580 Book of Concord  
Definition: Lutheran churches and movements: confessional, state, Pietist and free.  
Sources: ODCC 'Lutheranism'; Book of Concord

**FAM_119 · Reformed & Presbyterian Churches** — 13 members  
Parent stream: Reformation · Anchor: 1536 Geneva; 1560 Scotland; 1618-19 Dordt; 1646 Westminster  
Definition: Reformed and Calvinist churches, including Presbyterian, Puritan, Congregationalist and Reformed dissent.  
Sources: ODCC 'Reformed Churches', 'Presbyterianism'

**FAM_120 · Anglicanism** — 8 members  
Parent stream: Reformation · Anchor: 1534 Supremacy; 1549 Prayer Book; 1833 Oxford Movement; 2008 GAFCON  
Definition: The Church of England and churches in the Anglican Communion, including continuing and realignment bodies.  
Sources: ODCC 'Anglicanism'

**FAM_121 · Anabaptism** — 9 members  
Parent stream: Radical Reformation · Anchor: 1525 Zurich; 1534 Munster; 1536 Menno Simons  
Definition: 16th-century Radical Reformation movements of believers' baptism, non-resistance and separation: Mennonites, Hutterites, Amish and Brethren.  
Sources: ODCC 'Anabaptists'; Menno Simons

**FAM_122 · Baptist Churches** — 12 members  
Parent stream: Post-Reformation Free Church · Anchor: 1609 Smyth and Helwys; 1638 Particular Baptists; 1845 SBC  
Definition: Baptist denominations and movements: General, Particular, Seventh Day, Primitive, Landmark and others.  
Sources: ODCC 'Baptists'; Baptist histories

**FAM_123 · Quakerism (Religious Society of Friends)** — 3 members  
Parent stream: English Puritan and Radical Reformation · Anchor: c. 1650 George Fox; 1652 Pendle Hill  
Definition: The Religious Society of Friends and its unprogrammed, conservative and evangelical branches.  
Sources: ODCC 'Friends, Society of'

**FAM_124 · Methodism & Wesleyan-Holiness** — 7 members  
Parent stream: FAM_120 -> revival · Anchor: 1738 Aldersgate; 1784 American Methodism; 1865 Salvation Army; 1908 Nazarene  
Definition: Wesleyan, Methodist and Holiness churches and movements.  
Sources: ODCC 'Methodism', 'Holiness movement'

**FAM_125 · Pentecostalism & Charismatic Churches** — 14 members  
Parent stream: Wesleyan-Holiness / Restorationist -> Pentecostal revival · Anchor: 1901 Topeka; 1906 Azusa Street; 1914 Assemblies of God; 1982 Vineyard Movement  
Definition: Pentecostal and charismatic churches, including neo-charismatic and healing movements.  
Sources: ODCC 'Pentecostalism'; Synan, The Holiness-Pentecostal Tradition

**FAM_126 · Oneness Pentecostalism** — 2 members  
Parent stream: FAM_125 · Anchor: 1913 Arroyo Seco; 1916 Oneness General Assembly; 1945 UPCI  
Definition: Pentecostal bodies holding modalistic Oneness theology and Jesus-name baptism.  
Sources: ODCC 'Oneness Pentecostals'

**FAM_127 · Restorationist (Stone-Campbell)** — 4 members  
Parent stream: American Restoration Movement · Anchor: 1809 Campbell; 1832 union; 1906 a cappella split  
Definition: Stone-Campbell restorationist churches: Disciples of Christ, Churches of Christ, independent Christian Churches and the ICOC.  
Sources: ODCC 'Disciples of Christ'; Garrison and DeGroot

**FAM_128 · Plymouth Brethren** — 2 members  
Parent stream: 19th-c British Evangelicalism · Anchor: c. 1827-31 J. N. Darby; 1848 Exclusive/Open split  
Definition: The Plymouth Brethren assemblies, Exclusive and Open.  
Sources: ODCC 'Plymouth Brethren'

**FAM_129 · Seventh-day Adventism** — 3 members  
Parent stream: Millerite movement · Anchor: 1844 Great Disappointment; 1863 SDA  
Definition: Adventist bodies descended from Millerism and observing the seventh-day Sabbath.  
Sources: ODCC 'Adventists'; SDA histories

**FAM_130 · Latter-day Saints (Mormonism)** — 3 members  
Parent stream: 19th-c American Restorationism · Anchor: 1830 Book of Mormon; 1844 succession; 1860 RLDS  
Definition: Mormon restorationist churches: LDS, Community of Christ and fundamentalist bodies.  
Sources: ODCC 'Mormons'

### Modern & Restorationist Traditions (FAM_131–FAM_147)

**FAM_131 · Jehovah's Witnesses** — 1 member  
Parent stream: 19th-c American Restorationism · Anchor: 1870s Russell; 1884 Zion's Watch Tower; 1931 name  
Definition: The Watch Tower movement (Bible Students -> Jehovah's Witnesses).  
Sources: ODCC 'Jehovah's Witnesses'

**FAM_132 · Christadelphians** — 1 member  
Parent stream: 19th-c Restorationism · Anchor: 1844-48 John Thomas  
Definition: The Christadelphian ecclesias.  
Sources: ODCC 'Christadelphians'

**FAM_133 · Christian Science** — 1 member  
Parent stream: 19th-c metaphysical Christianity · Anchor: 1875 Science and Health; 1879 Church  
Definition: The Church of Christ, Scientist.  
Sources: ODCC 'Christian Science'

**FAM_134 · Swedenborgianism (New Church)** — 1 member  
Parent stream: 18th-c Swedenborgian movement · Anchor: 1787 Great Britain  
Definition: The New Church / Swedenborgian bodies.  
Sources: ODCC 'Swedenborgians'

**FAM_135 · African Independent Churches** — 5 members  
Parent stream: African Christianity (independent) · Anchor: 1918 Christ Apostolic Church; 1921 Kimbangu; 1924 ZCC; 1925 Cherubim & Seraphim  
Definition: African Instituted and Independent Churches founded by African prophets: ZCC, Kimbanguist, Aladura churches, Brotherhood of the Cross and Star.  
Sources: ODCC 'African Independent Churches'

**FAM_136 · New Apostolic Church** — 1 member  
Parent stream: Catholic Apostolic (Irvingite) movement · Anchor: 1830s Irvingites; 1863 New Apostolic Church  
Definition: The New Apostolic Church.  
Sources: ODCC 'Irvingites'; NAC histories

**FAM_137 · Modern Evangelical & Independent Churches** — 10 members  
Parent stream: 19th-20th c. Anglo-American evangelicalism · Anchor: 19th-c revivalism; 1887 C&MA; seeker-sensitive 1975  
Definition: Post-denominational and independent evangelical churches, revivalist networks and movements.  
Sources: Noll, The Rise of Evangelicalism; individual histories

**FAM_138 · Christian-Derived New Religious Movements** — 8 members  
Parent stream: 20th-21st c. new religions · Anchor: 1954 Unification Church; 1968 Family International; 1984 Shincheonji  
Definition: 20th-21st-century new religious movements originating in Christian milieus: INC, La Luz del Mundo, Unification Church, Family International, The Way, Shincheonji, WMSCOG, Church of Almighty God.  
Sources: ODCC 'New Religious Movements'; Melton, Encyclopedic Handbook

**FAM_139 · Israelite Identity Movements** — 2 members  
Parent stream: 19th-c British Israelism / Black Israelism · Anchor: c. 1880s; 1896 Crowdy  
Definition: Religious movements asserting Israelite descent or identity: Christian Identity and Black Hebrew Israelites.  
Sources: Barkun, Religion and the Racist Right; Chireau, Black Zion

**FAM_140 · Modern Esoteric & New Thought Movements** — 4 members  
Parent stream: 19th-20th c. esotericism and New Thought · Anchor: 1889 Unity; 1920 Self-Realization Fellowship; 1924 Lectorium Rosicrucianum  
Definition: Modern esoteric, spiritualist and New Thought movements using Christian vocabulary: Unity, Christian Spiritualist Church, Lectorium Rosicrucianum, Self-Realization Fellowship.  
Sources: ODCC 'New Thought'; Melton, Encyclopedic Handbook

**FAM_141 · Messianic Judaism** — 1 member  
Parent stream: 20th-c Jewish-Christian movement · Anchor: c. 1960s  
Definition: Messianic Jewish congregations.  
Sources: ODCC 'Messianic Judaism'

**FAM_142 · Mar Thoma Syrian Church** — 1 member  
Parent stream: Malankara Syrian + 1830s-80s Reformed reform · Anchor: 1653 Coonan Cross Oath; 1889 Mar Thoma  
Definition: The Mar Thoma Syrian Church of Malabar.  
Sources: ODCC 'Mar Thoma Church'

**FAM_143 · Spiritual Baptists (Shouter Baptists)** — 1 member  
Parent stream: 19th-c Caribbean Baptist missions · Anchor: 19th c. Trinidad  
Definition: The Spiritual / Shouter Baptist religion of Trinidad and Tobago and the Caribbean.  
Sources: ODCC 'Spiritual Baptists'; academic literature

**FAM_144 · Unitarianism & Universalism** — 3 members  
Parent stream: Radical Reformation / Enlightenment rationalism · Anchor: 1774 Unitarianism (London); 1793 Universalist Church (New England); 1961 UUA merger  
Definition: Unitarian and Universalist churches and their merged Unitarian Universalist Association.  
Sources: ODCC 'Unitarianism', 'Universalism'

**FAM_145 · Shakers (United Society of Believers)** — 1 member  
Parent stream: 18th-c British radical sect · Anchor: 1747 Ann Lee; 1774 America  
Definition: The celibate, communal, millenarian United Society of Believers in Christ's Second Appearing.  
Sources: ODCC 'Shakers'

**FAM_146 · Three-Self Patriotic Movement** — 1 member  
Parent stream: Chinese Protestant churches · Anchor: 1950 Three-Self Declaration; 1954 TSPM  
Definition: The state-recognised Protestant church structure in the People's Republic of China.  
Sources: China Christian Council histories

**FAM_147 · Progressive & Post-Evangelical Movements** — 2 members  
Parent stream: 20th-21st c. Anglo-American liberal and post-evangelical current · Anchor: 1990s emerging church; c. 2000s Progressive Christianity  
Definition: Trans-denominational progressive, emerging and post-evangelical movements.  
Sources: Movement literature; general histories

## 4. Judgement-call and adjudicated assignments

All 41 non-high rows. **medium** = judgement call, recorded and confirmed. The 11 rows marked “Decided:” were the contested items; the only assignment changed by adjudication is DENOM_092 Strigolniki (Proto-Reformation → Russian sectarian family).

| Denom | Name | Proposed family | Confidence | Issue / alternative |
|---|---|---|---|---|
| DENOM_019 | Alogi | Early Nontrinitarian Movements | medium | Decided: kept in Early Nontrinitarian Movements. Rejecting John's Logos is a Christological stance; Epiphanius says they otherwise believed as the Church and stayed in the churches, so the separatist/rigorist Early Schismatic family fits worse. Only source is Epiphanius; scholarship doubts a distinct sect. |
| DENOM_030 | Messalians (Euchites) | Early Schismatic, Rigorist & Ascetic Movements | medium | Messalians/Euchites were an ascetic prayer movement, not Gnostic; moved from Gnosticism to Early Schismatic/Ascetic. |
| DENOM_031 | Imperial Nicene Church | Nicene & Imperial Church (325-451) | medium | Imperial Nicene Church is the sole member of its family; alternative: treat 325-451 as a shared root node rather than a family. |
| DENOM_033 | Maronite Church | Eastern Catholic Churches | medium | Eastern Catholic, not Latin Rite; parent lineage is the Maronite/Syriac tradition. |
| DENOM_034 | Syro-Malabar Church | Eastern Catholic Churches | medium | Eastern Catholic (Syro-Malabar); separated from Latin-rite listing. |
| DENOM_035 | Ukrainian Greek Catholic Church | Eastern Catholic Churches | medium | Eastern Catholic (Ukrainian Greek Catholic, Union of Brest 1596). |
| DENOM_036 | Chaldean Catholic Church | Eastern Catholic Churches | medium | Eastern Catholic (Chaldean, 1552 split from the Church of the East). |
| DENOM_037 | Melkite Greek Catholic Church | Eastern Catholic Churches | medium | Eastern Catholic (Melkite, 1724 union). |
| DENOM_046 | Jansenists | Roman Catholic Church (Latin Rite) | medium | Jansenists remained a condemned movement inside the Roman Catholic lineage; family is not a communion label. |
| DENOM_049 | Liberal Catholic Church | Independent Catholic & Orthodox Churches | medium | Liberal Catholic Church: Old Catholic episcopal lineage plus Theosophical teaching; placed with Independent Catholic churches. |
| DENOM_059 | Army of Mary | Roman Catholic Church (Latin Rite) | medium | Decided: kept in Roman Catholic Church (Latin Rite). Born in 1970s Quebec Catholic Marian devotion; condemned and excommunicated 2007 over Marian claims (Quaternity; founder as reincarnation of Mary). A condemned movement inside the Catholic lineage, not a separate tradition and not a traditionalist body. |
| DENOM_060 | Liberation Theology | Roman Catholic Church (Latin Rite) | medium | Liberation Theology is a Catholic-born theological movement; not a separate church. |
| DENOM_072 | Celtic Christianity (Historic) | Celtic Christianity (Historic) | medium | Celtic Christianity is a single-member historic family; alternative: pre-Schism Western Latin family. |
| DENOM_081 | Waldensians | Proto-Reformation & Medieval Dissenters | medium | Waldensians began 1173 as a medieval dissent movement and joined the Reformed in 1532; placed with Proto-Reformation dissent. |
| DENOM_092 | Strigolniki | Russian Spiritual Christian & Sectarian Movements | medium | Decided: moved to Russian Spiritual Christian & Sectarian Movements. Russian (Novgorod) anti-clerical sect, c. 1370, with no tie to the Latin proto-Reformation; shares language, church context and provenance with the Russian sectarian stream. |
| DENOM_093 | Judaizers (Zhidovstvuyushchiye) | Russian Spiritual Christian & Sectarian Movements | medium | Judaizers (Zhidovstvuyushchiye, Novgorod c. 1470): Russian context, Old Testament observance; placed with Russian sectarians. |
| DENOM_104 | Confessing Church (Bekennende Kirche) | Lutheranism | medium | Confessing Church (1934): opposition movement within the German Lutheran-Reformed state church; placed in Lutheran lineage. |
| DENOM_109 | Remonstrants | Reformed & Presbyterian Churches | medium | Remonstrants: Arminian dissent within the Dutch Reformed church; family is lineage, not doctrinal agreement. |
| DENOM_127 | GAFCON | Anglicanism | medium | GAFCON is an Anglican realignment network, not a church body; family labels lineage/stream. |
| DENOM_129 | Mar Thoma Syrian Church | Mar Thoma Syrian Church | medium | Decided: kept as its own family. A distinct Malankara Syrian (West Syriac) church reshaped by 19th-c Anglican-influenced reform; not in communion with the Oriental Orthodox churches and not an Anglican member, so neither alternative fits. |
| DENOM_136 | Brethren in Christ | Anabaptism | medium | Brethren in Christ: Anabaptist-Pietist descendant; kept in Anabaptist lineage. |
| DENOM_137 | Schwarzenau Brethren | Anabaptism | medium | Schwarzenau Brethren: Anabaptist-Pietist descendant (1708); kept in Anabaptist lineage. |
| DENOM_138 | Bruderhof Communities | Anabaptism | medium | Bruderhof: Hutterite-derived communal movement (1920); kept in Anabaptist lineage. |
| DENOM_150 | Spiritual Baptists | Spiritual Baptists (Shouter Baptists) | medium | Decided: kept as its own family. Afro-Caribbean religion rooted in 19th-c Baptist missions but with its own mourning rituals, spirit possession and clergy ranks; not a Baptist body by doctrine or polity, and not Pentecostal. |
| DENOM_169 | Vineyard Movement | Pentecostalism & Charismatic Churches | medium | Reclassified 2026-12-26: neo-charismatic Third Wave movement rooted in the charismatic renewal and historic evangelicalism (Wikipedia, "Vineyard Movement"); charismatics belong to Pentecostalism & Charismatic Churches. Calvary Chapel stays FAM_137. |
| DENOM_170 | Calvary Chapel | Modern Evangelical & Independent Churches | medium | Kept 2026-12-26: independent evangelical fellowship from the Jesus Movement; separated from Pentecostalism and does not practise Pentecostal worship (Wikipedia, "Calvary Chapel Association"). |
| DENOM_176 | Zion Christian Church (ZCC) | African Independent Churches | medium | Zion Christian Church (1924): African Independent Church; moved from Restorationist bucket. |
| DENOM_177 | Kimbanguist Church | African Independent Churches | medium | Kimbanguist Church (1921): African Independent Church; moved from Restorationist bucket. |
| DENOM_178 | Church of God with Signs Following | Pentecostalism & Charismatic Churches | medium | Church of God with Signs Following: snake-handling Pentecostal movement; kept in Pentecostal lineage. |
| DENOM_195 | Iglesia ni Cristo | Christian-Derived New Religious Movements | medium | Decided: kept in Christian-Derived New Religious Movements. 1914 restorationist church with non-Trinitarian teaching and a founder-messenger doctrine; fits the NRM family, not evangelical or historic Protestant lineage. |
| DENOM_199 | Christ Community Church (Zion City) | Modern Evangelical & Independent Churches | medium | Decided: kept in Modern Evangelical & Independent Churches. The Zion City remnant of Dowie's theocratic, healing-focused movement is an independent evangelical congregation today; too small and absorbed to warrant its own family. |
| DENOM_202 | La Luz del Mundo | Christian-Derived New Religious Movements | medium | Decided: kept in Christian-Derived New Religious Movements. 1926 Mexican restorationist church with apostolic-founder authority and distinctive doctrines; fits the NRM family. |
| DENOM_205 | Brotherhood of the Cross and Star | African Independent Churches | medium | Brotherhood of the Cross and Star (1956): African Independent Church; moved from NRM bucket. |
| DENOM_206 | Christian Identity | Israelite Identity Movements | medium | Christian Identity: outgrowth of British Israelism; placed with Israelite Identity Movements (classification, not lineage). |
| DENOM_207 | Black Hebrew Israelites | Israelite Identity Movements | medium | Black Hebrew Israelites: 19th-c African-American movement (Crowdy 1896); shares the Israelite-identity family with Christian Identity as a classification, not a lineage. |
| DENOM_214 | Local Churches (Living Stream Ministry) | Modern Evangelical & Independent Churches | medium | Decided: kept in Modern Evangelical & Independent Churches. Trinitarian independent church network (Watchman Nee / Witness Lee) outside denominations; belongs to the independent evangelical stream, not the NRM family. |
| DENOM_215 | Cherubim and Seraphim (C&S) | African Independent Churches | medium | Cherubim & Seraphim (1925): Aladura African Independent Church; moved from Pentecostal. |
| DENOM_216 | Christ Apostolic Church (CAC) | African Independent Churches | medium | Christ Apostolic Church (1918): Aladura African Independent Church; moved from Pentecostal. |
| DENOM_219 | African Orthodox Church | Independent Catholic & Orthodox Churches | medium | Decided: kept in Independent Catholic & Orthodox Churches. Independent Black church with Orthodox rite and contested episcopal lineage, not in communion with canonical Orthodoxy; fits this family by definition. |
| DENOM_220 | Believers Eastern Church | Modern Evangelical & Independent Churches | medium | Decided: kept in Modern Evangelical & Independent Churches. Began as the GFA non-denominational evangelical mission; its episcopal/Eastern style is a later development with no canonical Catholic/Orthodox lineage, so it stays in the evangelical stream. |
| DENOM_230 | Messianic Judaism | Messianic Judaism | medium | Messianic Judaism: 20th-c movement; single-member family. Alternative: Modern Evangelical & Independent Churches. |

## 5. Migration mechanics (executed locally 2026-12-25)

1. **New family IDs `FAM_101`–`FAM_147`**; old `FAM_001`–`FAM_030` retired. Using a new ID block keeps old and new unambiguous during review and avoids silently repointing `FAM_009` etc. to a different member set.
2. **Families master**: `data/TheoCompass (v2.0) - FAMILIES.csv` now holds the 47 new families. The existing six-column schema was kept; rather than adding the five proposed columns, each family's `Description` carries its definition plus a `Lineage:` sentence naming the historical stream and any qualifying source notes. `Founded_Century`, `Region_Origin` and `Est_Members_Global` were re-authored from member denominations; historic/all-inactive families use `N/A (Historic)` for members.
3. **Per-denomination family field**: `docs/families_v3_mapping.csv` was applied to the `Denomination_Family` column of the export/TSV and to local D1 via `theocompass-api/migrations/0016_denomination_families_v3.sql`, which rebuilds the family table and updates `denominations.family` and `denomination_compass_coordinates.family` (all modes). 221 denomination rows changed; 9 already had the new family name.
4. **Docs**: `docs/DATA_AUTHORING_RULES.md` §3.1 now states the lineage rule and requires source evidence + reviewer approval for family changes. `docs/METHODOLOGY_GUIDE.md` was checked and had no family-clustering claim to change. The validator schema README example was updated to 47 families.
5. **Generated artifacts**: `precomputed/denomination_profiles.json` and the other precomputed outputs were rebuilt (47 family profiles; data version `2026.12.25-a6e07d63`), and `seed.sql` was regenerated (16,289 statements). `frontend/lib/taxonomy.ts` and `frontend/lib/palette.ts` group the 47 families under seven display groups and supply enough distinct shade steps per group. No old `FAM_0xx` IDs remain in shared code, the export or generated data; no family names existed in `data/i18n`.
6. **Validation**: 230/230 denominations map exactly once; export round-trip is byte-identical for all six masters; `node scripts/build_precomputed.js`, `generate_sql_seed --check-only`, the roadmap and seed-input tests pass; local D1 migration applied (51 statements) and seed ran, with 47 family rows, 230/230 denominations and 690/690 coordinate rows matching the mapping and family metadata. Frontend typecheck, token check and 133 tests pass; API suite passes (31 files, 561 tests). Remote D1/KV sync was not run.

## 6. How old families are redistributed

| Old family (FAM_001–030) | Members | New family breakdown (member counts) |
|---|---|---|
| Apostolic & Early Christianity | 4 | Apostolic & Pre-Nicene Christianity (4) |
| Early Jewish Christianity | 3 | Early Jewish Christianity (3) |
| Gnosticism & Esoteric Antiquity | 11 | Ancient Gnostic Sects (8); Modern Esoteric & New Thought Movements (2); Early Schismatic, Rigorist & Ascetic Movements (1) |
| Historical Dualism | 5 | Dualist Churches (Marcionite-Cathar Lineage) (5) |
| Early Schisms & Strict Observance | 7 | Early Schismatic, Rigorist & Ascetic Movements (7) |
| Early Nontrinitarians & Adoptionists | 5 | Early Nontrinitarian Movements (5) |
| Eastern & Oriental Orthodoxy | 12 | Oriental Orthodox Churches (5); Eastern Orthodox Churches (4); Nicene & Imperial Church (325-451) (1); Church of the East (Assyrian) (1); Independent Catholic & Orthodox Churches (1) |
| Roman Catholicism (Latin Core) | 22 | Roman Catholic Church (Latin Rite) (16); Eastern Catholic Churches (5); Celtic Christianity (Historic) (1) |
| Traditionalist Catholicism | 3 | Traditionalist Catholic Movements (2); Roman Catholic Church (Latin Rite) (1) |
| Independent & Liberal Catholicism | 5 | Independent Catholic & Orthodox Churches (5) |
| High-Church New Movements | 3 | Roman Catholic Church (Latin Rite) (1); Traditionalist Catholic Movements (1); New Apostolic Church (1) |
| Progressive Christianity & Universalism | 6 | Unitarianism & Universalism (3); Progressive & Post-Evangelical Movements (2); Roman Catholic Church (Latin Rite) (1) |
| Old Calendar & Traditionalist Orthodox | 3 | Eastern Orthodox Churches (3) |
| Anti-Sacerdotal Primitivist | 5 | Russian Spiritual Christian & Sectarian Movements (3); Proto-Reformation & Medieval Dissenters (2) |
| Unitarian & Hebrew Roots | 3 | Russian Spiritual Christian & Sectarian Movements (2); Christadelphians (1) |
| Confessional Reformed & Presbyterian | 13 | Reformed & Presbyterian Churches (12); Proto-Reformation & Medieval Dissenters (1) |
| Pre-Reformation Dissenters | 7 | Proto-Reformation & Medieval Dissenters (7) |
| Confessional Lutheranism | 8 | Lutheranism (8) |
| Mainline & Historic Protestantism | 19 | Anglicanism (5); Baptist Churches (5); Lutheranism (2); Quakerism (Religious Society of Friends) (2); Methodism & Wesleyan-Holiness (2); Reformed & Presbyterian Churches (1); Mar Thoma Syrian Church (1); Three-Self Patriotic Movement (1) |
| Anglo-Catholic & High Church | 3 | Anglicanism (3) |
| Anabaptist | 9 | Anabaptism (9) |
| Conservative Baptist & Calvinist | 9 | Baptist Churches (6); Plymouth Brethren (2); Modern Evangelical & Independent Churches (1) |
| Independent Evangelicalism | 13 | Modern Evangelical & Independent Churches (10); Baptist Churches (1); Quakerism (Religious Society of Friends) (1); Messianic Judaism (1) |
| Pentecostal & Charismatic | 17 | Pentecostalism & Charismatic Churches (13); African Independent Churches (2); Christian-Derived New Religious Movements (1); Spiritual Baptists (Shouter Baptists) (1) |
| Wesleyan & Holiness Movements | 5 | Methodism & Wesleyan-Holiness (5) |
| Oneness Pentecostalism | 2 | Oneness Pentecostalism (2) |
| Modern Restorationist Movements | 21 | Christian-Derived New Religious Movements (7); Latter-day Saints (Mormonism) (3); African Independent Churches (3); Israelite Identity Movements (2); Modern Esoteric & New Thought Movements (2); Jehovah's Witnesses (1); Christian Science (1); Swedenborgianism (New Church) (1); Shakers (United Society of Believers) (1) |
| Restorationist (Stone-Campbell) | 4 | Restorationist (Stone-Campbell) (4) |
| Sabbatarian & Adventist Movements | 3 | Seventh-day Adventism (3) |

## 7. Decisions taken

1. **Taken (2026-12-25):** reviewer confirmed the lineage rule in §1 — family ≠ communion, single-member families allowed — and the 47-family catalogue.
2. **Taken (2026-12-25):** the 11 contested rows were delegated to the author. All are decided with rationale in §4 (notes beginning “Decided:”); only DENOM_092 Strigolniki moves (FAM_116 → FAM_117). Final confidence: 189 high, 41 medium.
3. **Resolved (2026-12-25):** keep the existing six-column family schema and put lineage detail in each family's `Description`; add columns later only if a query or editor needs them as structured fields.
4. **Done locally (2026-12-25):** §5 was executed and validated against the working tree and local D1. Commit/push, remote D1 migration/seed and KV sync remain undone and require separate approval.
