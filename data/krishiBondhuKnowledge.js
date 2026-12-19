// Curated, bilingual Bangladesh crop knowledge for the in-app KrishiBondhu center.
// Summaries are based on publicly available institutional guidance. They are not live API data.
// Do not treat general guidance as a substitute for soil tests or local DAE/extension advice.
const crops = [
  {
    id:'rice', names:['rice','miniket rice','ধান','মিনিকেট ধান'], name:'Rice (Boro, Aman & Aus)', nameBn:'ধান (বোরো, আমন ও আউশ)',
    season:'Boro / Aman / Aus', seasonBn:'বোরো / আমন / আউশ',
    summary:'Choose the season and a released variety suited to your area, water availability and planting window. “Miniket” is often a market name, so confirm the actual seed variety.',
    summaryBn:'এলাকা, পানির প্রাপ্যতা ও রোপণের সময় অনুযায়ী মৌসুম এবং অনুমোদিত জাত নির্বাচন করুন। “মিনিকেট” অনেক সময় বাজারের নাম—বীজের প্রকৃত জাত নিশ্চিত করুন।',
    topics:[
      {id:'cultivation',title:'Cultivation process',titleBn:'চাষাবাদ পদ্ধতি',items:[
        ['Choose season & variety','Select Boro, Aman or Aus based on local calendar, irrigation and flood/water conditions. Buy certified seed of a released variety and keep the label.','মৌসুম ও জাত নির্বাচন','মৌসুমি ক্যালেন্ডার, সেচ এবং বন্যা/পানির অবস্থা দেখে বোরো, আমন বা আউশ নির্বাচন করুন। অনুমোদিত জাতের প্রত্যয়িত বীজ কিনে লেবেল সংরক্ষণ করুন।'],
        ['Seedbed & land preparation','Prepare a clean, level seedbed or use an appropriate direct-seeding method. Puddle and level transplanted-rice fields where suitable; ensure drainage channels are functional.','বীজতলা ও জমি তৈরি','পরিষ্কার ও সমতল বীজতলা তৈরি করুন অথবা উপযুক্ত সরাসরি বপন পদ্ধতি নিন। চারা রোপণের ধানে প্রয়োজনমতো কাদা তৈরি ও জমি সমান করুন; পানি নিষ্কাশনের নালা সচল রাখুন।'],
        ['Transplanting & spacing','Use healthy, appropriately aged seedlings and follow the variety- and season-specific BRRI/DAE spacing recommendation. Avoid overcrowding and fill missing hills early.','চারা রোপণ ও দূরত্ব','সুস্থ ও উপযুক্ত বয়সের চারা ব্যবহার করুন। জাত ও মৌসুম অনুযায়ী BRRI/কৃষি সম্প্রসারণ অধিদপ্তরের দূরত্ব অনুসরণ করুন। অতিরিক্ত ঘন রোপণ এড়িয়ে দ্রুত ফাঁকা স্থান পূরণ করুন।'],
        ['Nutrients & water','Base fertilizer decisions on soil test and the BARC/Khamari recommendation for your upazila, land type and variety. Keep water shallow when needed; avoid continuous deep flooding and drain before harvest as locally advised.','সার ও পানি ব্যবস্থাপনা','মাটি পরীক্ষা এবং উপজেলা, জমির ধরন ও জাতভিত্তিক BARC/খামারি সুপারিশ অনুযায়ী সার দিন। প্রয়োজনমতো অল্প পানি রাখুন; দীর্ঘ সময় গভীর পানি জমিয়ে রাখবেন না এবং স্থানীয় পরামর্শ অনুযায়ী কাটার আগে পানি নামান।'],
        ['Harvest & storage','Harvest at the recommended maturity stage when most grains are mature. Dry grain to a safe storage moisture level, clean it and store in a dry, pest-managed place.','ফসল সংগ্রহ ও সংরক্ষণ','অধিকাংশ ধান পেকে গেলে সুপারিশকৃত পরিপক্বতায় কাটুন। নিরাপদ সংরক্ষণ আর্দ্রতা পর্যন্ত শুকিয়ে পরিষ্কার করে শুকনো ও পোকামাকড় নিয়ন্ত্রিত স্থানে রাখুন।'],
      ]},
      {id:'faq',title:'Frequently asked questions',titleBn:'সাধারণ প্রশ্নোত্তর',items:[
        ['How do I choose Boro, Aman or Aus?','Match the crop season to your local planting window, irrigation supply, flood risk and the variety duration. Check the upazila crop calendar before buying seed.','বোরো, আমন না আউশ কীভাবে বাছব?','স্থানীয় রোপণ সময়, সেচ, বন্যার ঝুঁকি ও জাতের জীবনকাল মিলিয়ে মৌসুম বাছুন। বীজ কেনার আগে উপজেলা ফসল ক্যালেন্ডার দেখুন।'],
        ['Why are my rice seedlings weak?','Common contributing factors include poor seed quality, overcrowded or shaded seedbeds, water mismanagement and nutrient problems. Inspect the seedbed and ask a local extension officer before applying chemicals.','ধানের চারা দুর্বল হচ্ছে কেন?','নিম্নমানের বীজ, অতিঘন বা ছায়াযুক্ত বীজতলা, পানি ব্যবস্থাপনার ভুল ও পুষ্টির ঘাটতি কারণ হতে পারে। রাসায়নিক ব্যবহারের আগে বীজতলা পরীক্ষা করে কৃষি কর্মকর্তার পরামর্শ নিন।'],
        ['When should I stop irrigation before harvest?','Timing depends on soil, weather, crop stage and variety. Follow BRRI/DAE local guidance; do not drain so early that grain filling is affected.','কাটার আগে কখন সেচ বন্ধ করব?','সময় মাটি, আবহাওয়া, ফসলের পর্যায় ও জাতের ওপর নির্ভর করে। BRRI/কৃষি কর্মকর্তার স্থানীয় নির্দেশনা নিন; খুব আগে পানি সরিয়ে শস্য পূর্ণ হওয়া ব্যাহত করবেন না।']
      ]},
      {id:'prevention',title:'Pest & disease prevention',titleBn:'রোগ ও পোকা প্রতিরোধ',items:[
        ['Start with clean seed','Use certified seed and healthy seedlings; remove volunteer rice and weeds that can host pests. Keep field bunds and drainage managed.','পরিষ্কার বীজ দিয়ে শুরু করুন','প্রত্যয়িত বীজ ও সুস্থ চারা ব্যবহার করুন; পোকা আশ্রয় নিতে পারে এমন আগের ধানের গাছ ও আগাছা সরান। আইল ও পানি নিষ্কাশন ঠিক রাখুন।'],
        ['Scout the field regularly','Inspect plants at different growth stages, especially leaf, stem base and panicles. Record the affected area and seek diagnosis from the project disease module or DAE before treatment.','নিয়মিত জমি পর্যবেক্ষণ করুন','বৃদ্ধির বিভিন্ন পর্যায়ে পাতা, গোড়া ও শীষ দেখুন। আক্রান্ত অংশ নোট করে ব্যবস্থা নেওয়ার আগে প্রকল্পের রোগ মডিউল বা কৃষি কর্মকর্তার মাধ্যমে রোগ শনাক্ত করুন।'],
        ['Use integrated management','Maintain balanced nutrition, suitable spacing and field sanitation. Use only locally registered products at label rates when an expert confirms they are needed.','সমন্বিত ব্যবস্থাপনা নিন','সুষম পুষ্টি, উপযুক্ত দূরত্ব ও জমির পরিচ্ছন্নতা বজায় রাখুন। বিশেষজ্ঞ প্রয়োজন নিশ্চিত করলে কেবল অনুমোদিত পণ্য লেবেল অনুযায়ী ব্যবহার করুন।']
      ]},
      {id:'profit',title:'Improve farm profit',titleBn:'লাভ বাড়ানোর উপায়',items:[
        ['Control avoidable costs','Use soil-test-based fertilizer, quality seed at the right rate and irrigation only when needed. Keep a per-bigha record of seed, fertilizer, labour, irrigation and machinery costs.','অপ্রয়োজনীয় খরচ কমান','মাটি পরীক্ষাভিত্তিক সার, সঠিক হারে ভালো বীজ এবং প্রয়োজনমতো সেচ দিন। প্রতি বিঘায় বীজ, সার, শ্রম, সেচ ও যন্ত্রের খরচ লিখে রাখুন।'],
        ['Reduce harvest and storage loss','Coordinate labour and threshing before maturity, dry grain promptly and store safely. Separate clean, uniform grain lots.','কাটা ও সংরক্ষণের ক্ষতি কমান','পাকার আগেই শ্রমিক ও মাড়াইয়ের ব্যবস্থা করুন, দ্রুত শুকান এবং নিরাপদে রাখুন। পরিষ্কার ও সমজাতীয় ধান আলাদা রাখুন।'],
        ['Compare selling channels','Compare farm-gate, local market and group-selling offers after transport, handling and commission costs. Do not rely on an unverified price forecast.','বিক্রির পথ তুলনা করুন','পরিবহন, ওঠানো-নামানো ও কমিশন বাদ দিয়ে খামারদর, স্থানীয় বাজার ও দলবদ্ধ বিক্রির প্রস্তাব তুলনা করুন। যাচাইহীন দর-পূর্বাভাসের ওপর নির্ভর করবেন না।']
      ]}
    ]
  },
  {
    id:'potato', names:['potato','diamond potato','আলু','ডায়মন্ড আলু','ডায়মন্ড আলু'], name:'Potato', nameBn:'আলু', season:'Rabi / winter', seasonBn:'রবি / শীত', summary:'Use healthy, disease-free seed tubers and well-drained soil. Planting date and variety maturity strongly affect yield and market timing.', summaryBn:'সুস্থ ও রোগমুক্ত বীজ আলু এবং পানি নিষ্কাশনযোগ্য মাটি ব্যবহার করুন। রোপণের সময় ও জাতের পরিপক্বতা ফলন ও বাজারে বিক্রির সময়কে প্রভাবিত করে।',
    topics:[
      {id:'cultivation',title:'Cultivation process',titleBn:'চাষাবাদ পদ্ধতি',items:[
        ['Land & seed selection','Choose loose, well-drained soil and certified, healthy seed tubers of a suitable variety. Avoid tubers with rot, cuts or suspicious spots.','জমি ও বীজ নির্বাচন','ঝুরঝুরে ও পানি নিষ্কাশনযোগ্য মাটি এবং উপযুক্ত জাতের প্রত্যয়িত সুস্থ বীজ আলু নিন। পচা, কাটা বা সন্দেহজনক দাগযুক্ত আলু বাদ দিন।'],
        ['Planting','Prepare ridges or beds with drainage. Plant at the locally recommended spacing and depth for the variety and seed size; avoid waterlogging.','রোপণ','নালা-নিষ্কাশনসহ বেড বা সারি তৈরি করুন। জাত ও বীজের আকার অনুযায়ী স্থানীয় সুপারিশকৃত দূরত্ব ও গভীরতায় রোপণ করুন; জলাবদ্ধতা এড়ান।'],
        ['Earthing up & nutrients','Earth up when plants are established so developing tubers remain covered. Use soil-test-based fertilizer recommendations; avoid excess nitrogen that can delay maturity.','মাটি তুলে দেওয়া ও সার','গাছ প্রতিষ্ঠিত হলে গোড়ায় মাটি তুলে দিন, যাতে আলু ঢেকে থাকে। মাটি পরীক্ষাভিত্তিক সার দিন; অতিরিক্ত নাইট্রোজেন পরিপক্বতা বিলম্বিত করতে পারে।'],
        ['Irrigation & harvest','Keep moisture reasonably even, especially during tuber development, but do not flood the field. Harvest after skin set and maturity; cure and grade tubers before storage or sale.','সেচ ও সংগ্রহ','আলু গঠনের সময় মাটিতে মোটামুটি সমান আর্দ্রতা রাখুন, তবে জমি ডুবিয়ে রাখবেন না। পরিপক্বতা ও খোসা শক্ত হলে তুলুন; সংরক্ষণ বা বিক্রির আগে শুকিয়ে গ্রেডিং করুন।']
      ]},
      {id:'faq',title:'Frequently asked questions',titleBn:'সাধারণ প্রশ্নোত্তর',items:[
        ['Why do potato tubers rot?','Waterlogging, infected seed, wounds and poor storage ventilation can contribute. Use clean seed, raised beds/drainage and remove rotting tubers from storage.','আলু পচে যায় কেন?','জলাবদ্ধতা, আক্রান্ত বীজ, ক্ষত এবং সংরক্ষণে বাতাস চলাচলের অভাব কারণ হতে পারে। পরিষ্কার বীজ, উঁচু বেড ও ভালো নিষ্কাশন রাখুন এবং পচা আলু আলাদা করুন।'],
        ['When is potato ready to harvest?','Use the variety maturity guide and inspect whether haulms are drying and skins are firm. Avoid harvesting in saturated soil; confirm timing with local extension advice.','আলু কখন তুলব?','জাতের পরিপক্বতার নির্দেশনা দেখুন, গাছ শুকানো ও আলুর খোসা শক্ত হয়েছে কি না পরীক্ষা করুন। ভেজা/জলাবদ্ধ মাটিতে তোলা এড়িয়ে স্থানীয় পরামর্শ নিন।'],
        ['Can I save my own seed potatoes?','Only keep healthy, true-to-type tubers from a reliable, disease-managed crop and store them under suitable conditions. Certified seed is safer when seed health is uncertain.','নিজের আলু বীজ হিসেবে রাখতে পারি?','বিশ্বস্ত ও রোগ-ব্যবস্থাপিত ক্ষেতের সুস্থ, জাত-সঠিক আলু উপযুক্ত পরিবেশে রাখুন। বীজের স্বাস্থ্য নিশ্চিত না হলে প্রত্যয়িত বীজ নিরাপদ।']
      ]},
      {id:'prevention',title:'Pest & disease prevention',titleBn:'রোগ ও পোকা প্রতিরোধ',items:[
        ['Prevent late blight conditions','Avoid prolonged leaf wetness and overcrowding; maintain drainage and inspect during cool, humid weather. If suspicious lesions appear, get a local diagnosis quickly.','লেট ব্লাইটের অনুকূল অবস্থা কমান','পাতা দীর্ঘ সময় ভেজা থাকা ও অতিঘন গাছ এড়ান; পানি নিষ্কাশন ঠিক রাখুন এবং ঠান্ডা-আর্দ্র আবহাওয়ায় বেশি নজর দিন। সন্দেহজনক দাগ হলে দ্রুত স্থানীয় রোগ শনাক্তকরণ নিন।'],
        ['Rotate crops & remove sources','Avoid planting potato repeatedly in the same plot; rotate with non-host crops and remove volunteer plants and rotting tubers.','ফসল পর্যায়ক্রম ও উৎস অপসারণ','একই জমিতে বারবার আলু করবেন না; বিকল্প ফসলের সঙ্গে পর্যায়ক্রম করুন এবং আগের আলুর গাছ ও পচা কন্দ সরান।'],
        ['Safe plant protection','Do not spray by symptom guess. Confirm the problem and use only registered products following the label, protective equipment and pre-harvest interval.','নিরাপদ বালাই ব্যবস্থাপনা','লক্ষণ দেখে অনুমান করে স্প্রে করবেন না। সমস্যা নিশ্চিত করে অনুমোদিত পণ্য লেবেল, সুরক্ষা সরঞ্জাম ও ফসল তোলার আগের বিরতি মেনে ব্যবহার করুন।']
      ]},
      {id:'profit',title:'Improve farm profit',titleBn:'লাভ বাড়ানোর উপায়',items:[
        ['Grade by size and quality','Separate damaged, small and uniform marketable tubers. Clean handling and consistent grades can improve buyer confidence.','আকার ও মান অনুযায়ী গ্রেডিং','ক্ষতিগ্রস্ত, ছোট ও সমমানের বিক্রিযোগ্য আলু আলাদা করুন। পরিষ্কারভাবে ধরাধরি ও সমান গ্রেড ক্রেতার আস্থা বাড়াতে পারে।'],
        ['Plan storage carefully','Compare immediate sale with storage only after counting storage, weight loss, sprouting, transport and financing costs.','পরিকল্পিতভাবে সংরক্ষণ','সংরক্ষণ, ওজন কমা, অঙ্কুর, পরিবহন ও অর্থায়নের খরচ হিসাব করে তবেই সঙ্গে সঙ্গে বিক্রি ও সংরক্ষণের তুলনা করুন।'],
        ['Track cost per kg','Record seed, fertilizer, irrigation, labour, machinery, packaging and transport; calculate break-even price before accepting an offer.','প্রতি কেজির খরচ হিসাব','বীজ, সার, সেচ, শ্রম, যন্ত্র, প্যাকেট ও পরিবহনের খরচ লিখুন; প্রস্তাব গ্রহণের আগে লাভ-ক্ষতির সমতা মূল্য হিসাব করুন।']
      ]}
    ]
  },
  {
    id:'onion', names:['onion','deshi onion','পেঁয়াজ','পেঁয়াজ','দেশি পেঁয়াজ'], name:'Onion', nameBn:'পেঁয়াজ', season:'Rabi / winter (variety dependent)', seasonBn:'রবি / শীত (জাতভেদে)', summary:'Onion needs a well-drained field and careful moisture management. Variety, planting method and curing determine bulb size and storage life.', summaryBn:'পেঁয়াজের জন্য পানি নিষ্কাশনযোগ্য জমি ও সতর্ক আর্দ্রতা ব্যবস্থাপনা দরকার। জাত, রোপণ পদ্ধতি ও শুকানো কন্দের আকার ও সংরক্ষণকাল নির্ধারণ করে।',
    topics:[
      {id:'cultivation',title:'Cultivation process',titleBn:'চাষাবাদ পদ্ধতি',items:[
        ['Choose suitable variety & method','Select a locally recommended variety and decide between transplanting and direct seeding according to season, seed availability and extension advice.','উপযুক্ত জাত ও পদ্ধতি','স্থানীয়ভাবে সুপারিশকৃত জাত নিন। মৌসুম, বীজের প্রাপ্যতা ও কৃষি কর্মকর্তার পরামর্শ অনুযায়ী চারা রোপণ বা সরাসরি বপন বাছুন।'],
        ['Prepare fine, raised beds','Prepare a fine tilth with good drainage. Onion roots are shallow, so avoid hard clods and waterlogged beds.','ঝুরঝুরে উঁচু বেড','ভালো নিষ্কাশনসহ ঝুরঝুরে মাটি তৈরি করুন। পেঁয়াজের শিকড় অগভীর, তাই বড় ঢেলা ও জলাবদ্ধতা এড়ান।'],
        ['Manage nutrients & water','Use soil-test-based balanced fertilizer. Maintain even moisture during bulb development but reduce excess irrigation near maturity.','সার ও পানি ব্যবস্থাপনা','মাটি পরীক্ষাভিত্তিক সুষম সার দিন। কন্দ গঠনের সময় সমান আর্দ্রতা রাখুন, তবে পরিপক্বতার কাছে অতিরিক্ত সেচ কমান।'],
        ['Harvest & cure','Harvest when tops naturally bend/fall as recommended for the variety. Cure bulbs in a shaded, airy place until necks and outer skins are dry before storage.','সংগ্রহ ও শুকানো','জাত অনুযায়ী পাতা স্বাভাবিকভাবে নুয়ে পড়লে তুলুন। সংরক্ষণের আগে ছায়াযুক্ত বাতাস চলাচল করে এমন স্থানে গলা ও বাইরের খোসা শুকান।']
      ]},
      {id:'faq',title:'Frequently asked questions',titleBn:'সাধারণ প্রশ্নোত্তর',items:[
        ['Why are onion bulbs small?','Possible factors include unsuitable variety, dense spacing, poor nutrient balance, weeds, water stress or planting outside the recommended window. Review field records and local recommendations.','পেঁয়াজের কন্দ ছোট হচ্ছে কেন?','অনুপযুক্ত জাত, ঘন রোপণ, পুষ্টির ভারসাম্যহীনতা, আগাছা, পানির চাপ বা ভুল সময়ে রোপণ কারণ হতে পারে। জমির তথ্য ও স্থানীয় সুপারিশ যাচাই করুন।'],
        ['How do I reduce storage loss?','Cure bulbs fully, remove injured or diseased bulbs, use ventilated dry storage and inspect regularly. Never store wet bulbs in sealed bags.','সংরক্ষণে ক্ষতি কীভাবে কমাব?','কন্দ ভালোভাবে শুকান, ক্ষতিগ্রস্ত বা রোগাক্রান্ত কন্দ বাদ দিন, বাতাস চলাচল করে এমন শুকনো স্থানে রাখুন ও নিয়মিত দেখুন। ভেজা কন্দ বন্ধ ব্যাগে রাখবেন না।'],
        ['Can onion be grown in another season?','Some varieties and production systems may suit other seasons, but heat, rainfall, disease pressure and storage quality differ. Confirm local variety recommendations first.','অন্য মৌসুমে পেঁয়াজ করা যায়?','কিছু জাত ও পদ্ধতি অন্য মৌসুমে উপযোগী হতে পারে, তবে তাপ, বৃষ্টি, রোগের চাপ ও সংরক্ষণমান ভিন্ন হয়। আগে স্থানীয় জাতের সুপারিশ নিশ্চিত করুন।']
      ]},
      {id:'prevention',title:'Pest & disease prevention',titleBn:'রোগ ও পোকা প্রতিরোধ',items:[
        ['Use healthy planting material','Use clean seed/seedlings and avoid planting material with rot or lesions. Keep nursery and field drainage clear.','সুস্থ রোপণ উপকরণ','পরিষ্কার বীজ/চারা ব্যবহার করুন; পচা বা দাগযুক্ত উপকরণ বাদ দিন। বীজতলা ও জমির পানি নিষ্কাশন সচল রাখুন।'],
        ['Avoid prolonged leaf wetness','Use suitable spacing, irrigate near the soil rather than wetting foliage where practical, and avoid late-day overhead irrigation.','পাতা দীর্ঘ সময় ভেজা রাখবেন না','উপযুক্ত দূরত্ব রাখুন; সম্ভব হলে পাতার বদলে গোড়ায় পানি দিন এবং বিকেলে ওপর থেকে সেচ এড়ান।'],
        ['Rotate and monitor','Rotate with non-allium crops where feasible, remove infected residues and get symptoms identified before applying plant protection products.','ফসল পর্যায়ক্রম ও নজরদারি','সম্ভব হলে পেঁয়াজ-রসুন নয় এমন ফসলের সঙ্গে পর্যায়ক্রম করুন, আক্রান্ত অবশিষ্টাংশ সরান এবং বালাইনাশক দেওয়ার আগে লক্ষণ শনাক্ত করুন।']
      ]},
      {id:'profit',title:'Improve farm profit',titleBn:'লাভ বাড়ানোর উপায়',items:[
        ['Improve curing and grading','Separate large, medium, small and damaged bulbs. Proper curing and dry packaging reduce avoidable losses.','শুকানো ও গ্রেডিং উন্নত করুন','বড়, মাঝারি, ছোট ও ক্ষতিগ্রস্ত কন্দ আলাদা করুন। ভালোভাবে শুকানো ও শুকনো প্যাকেজিং ক্ষতি কমায়।'],
        ['Choose the market window carefully','Compare current local buyer offers and storage costs; onion prices fluctuate and storage is not automatically profitable.','বাজারের সময় বুঝে বিক্রি','স্থানীয় ক্রেতার বর্তমান প্রস্তাব ও সংরক্ষণ খরচ তুলনা করুন; পেঁয়াজের দাম ওঠানামা করে, সংরক্ষণ সবসময় লাভজনক নয়।'],
        ['Reduce input waste','Keep a field log and use balanced nutrients based on soil and crop stage rather than repeating fertilizer by habit.','উপকরণের অপচয় কমান','জমির খরচ লিখুন এবং অভ্যাসবশত সার না দিয়ে মাটি ও ফসলের পর্যায় অনুযায়ী সুষম পুষ্টি দিন।']
      ]}
    ]
  },
  {
    id:'tomato', names:['tomato','red tomato','টমেটো','লাল টমেটো'], name:'Tomato', nameBn:'টমেটো', season:'Rabi / winter; heat-tolerant types for suitable warm periods', seasonBn:'রবি / শীত; উপযুক্ত উষ্ণ সময়ে তাপসহিষ্ণু জাত', summary:'Choose a variety for the season and market. Tomato benefits from nursery care, staking where needed, regular moisture and timely picking.', summaryBn:'মৌসুম ও বাজার অনুযায়ী জাত নির্বাচন করুন। টমেটো চাষে বীজতলার যত্ন, প্রয়োজনে খুঁটি, নিয়মিত আর্দ্রতা ও সময়মতো ফল সংগ্রহ গুরুত্বপূর্ণ।',
    topics:[
      {id:'cultivation',title:'Cultivation process',titleBn:'চাষাবাদ পদ্ধতি',items:[
        ['Select variety & raise seedlings','Choose a variety suited to the season, heat/rainfall and buyer preference. Raise sturdy seedlings in a clean nursery with good drainage.','জাত নির্বাচন ও চারা তৈরি','মৌসুম, তাপ/বৃষ্টি ও ক্রেতার চাহিদা অনুযায়ী জাত নিন। পরিষ্কার ও পানি নিষ্কাশনযোগ্য বীজতলায় সবল চারা তৈরি করুন।'],
        ['Prepare field & transplant','Prepare raised beds or ridges where drainage is needed. Transplant healthy seedlings at locally recommended spacing and water them in gently.','জমি তৈরি ও চারা রোপণ','নিষ্কাশনের প্রয়োজন হলে উঁচু বেড বা সারি তৈরি করুন। স্থানীয় সুপারিশকৃত দূরত্বে সুস্থ চারা লাগিয়ে হালকা সেচ দিন।'],
        ['Support, prune & feed','Stake or support plants when needed. Keep weeds controlled and use balanced, soil-test-based nutrients; avoid excess nitrogen that encourages leafy growth.','খুঁটি, ছাঁটাই ও পুষ্টি','প্রয়োজনমতো খুঁটি দিন। আগাছা নিয়ন্ত্রণ ও মাটি পরীক্ষাভিত্তিক সুষম পুষ্টি দিন; অতিরিক্ত নাইট্রোজেন পাতার বৃদ্ধি বাড়াতে পারে।'],
        ['Irrigation & picking','Avoid alternating severe drought and excess water. Pick fruits at the maturity stage required by the market and handle gently to prevent bruising.','সেচ ও ফল সংগ্রহ','অতিরিক্ত শুকনো ও অতিরিক্ত ভেজা অবস্থার পালাবদল এড়ান। বাজার অনুযায়ী পরিপক্বতায় ফল তুলুন এবং আঘাত এড়িয়ে ধরুন।']
      ]},
      {id:'faq',title:'Frequently asked questions',titleBn:'সাধারণ প্রশ্নোত্তর',items:[
        ['Why do tomato flowers drop?','Heat or cold stress, irregular watering, excess nitrogen and poor pollination can contribute. Check the variety’s temperature suitability and keep moisture consistent.','টমেটোর ফুল ঝরে কেন?','অতিরিক্ত গরম/ঠান্ডা, অনিয়মিত সেচ, অতিরিক্ত নাইট্রোজেন ও পরাগায়নের সমস্যা কারণ হতে পারে। জাতের তাপমাত্রা উপযোগিতা দেখুন ও আর্দ্রতা স্থির রাখুন।'],
        ['Why do fruits crack?','Irregular water supply, especially a heavy watering after a dry period, can cause cracking. Maintain more even soil moisture and harvest ripe fruits promptly.','টমেটো ফেটে যায় কেন?','বিশেষ করে শুকনো সময়ের পর হঠাৎ বেশি পানি দিলে ফল ফাটতে পারে। মাটির আর্দ্রতা সমান রাখুন ও পাকা ফল দ্রুত তুলুন।'],
        ['How can I get more uniform fruit?','Use suitable variety, healthy seedlings, balanced nutrients, consistent moisture and timely harvest. Grade fruit by size and maturity after picking.','একই মানের ফল কীভাবে পাব?','উপযুক্ত জাত, সুস্থ চারা, সুষম পুষ্টি, নিয়মিত আর্দ্রতা ও সময়মতো সংগ্রহ নিশ্চিত করুন। তোলার পর আকার ও পরিপক্বতা অনুযায়ী গ্রেডিং করুন।']
      ]},
      {id:'prevention',title:'Pest & disease prevention',titleBn:'রোগ ও পোকা প্রতিরোধ',items:[
        ['Start with healthy seedlings','Use clean nursery media, healthy seed and adequate spacing. Remove badly affected plants and crop residues as advised.','সুস্থ চারা দিয়ে শুরু','পরিষ্কার বীজতলা, সুস্থ বীজ ও যথাযথ দূরত্ব ব্যবহার করুন। স্থানীয় পরামর্শ অনুযায়ী বেশি আক্রান্ত গাছ ও অবশিষ্টাংশ সরান।'],
        ['Reduce humidity and splash','Use raised beds, drainage, staking and mulch where appropriate. Avoid wetting leaves late in the day and avoid working among wet plants.','আর্দ্রতা ও পানির ছিটা কমান','উপযুক্ত ক্ষেত্রে উঁচু বেড, নিষ্কাশন, খুঁটি ও মালচ ব্যবহার করুন। বিকেলে পাতা ভেজানো এবং ভেজা গাছের মধ্যে কাজ করা এড়ান।'],
        ['Scout and identify first','Check leaf undersides, stems and fruit regularly. Use the disease module/DAE for diagnosis; apply only locally registered controls after confirmation.','আগে পর্যবেক্ষণ ও শনাক্তকরণ','পাতার নিচ, কাণ্ড ও ফল নিয়মিত দেখুন। রোগ শনাক্তে প্রকল্পের রোগ মডিউল/কৃষি কর্মকর্তার সাহায্য নিন; নিশ্চিত হওয়ার পর অনুমোদিত ব্যবস্থা নিন।']
      ]},
      {id:'profit',title:'Improve farm profit',titleBn:'লাভ বাড়ানোর উপায়',items:[
        ['Plan harvest frequency','Harvest regularly at the buyer’s preferred maturity. Separate ripe, turning and green fruit when the market rewards consistent lots.','সংগ্রহের সময় পরিকল্পনা','ক্রেতার পছন্দের পরিপক্বতায় নিয়মিত ফল তুলুন। বাজারে সমজাতীয় পণ্যের মূল্য থাকলে পাকা, আধাপাকা ও কাঁচা ফল আলাদা রাখুন।'],
        ['Reduce handling damage','Use clean, ventilated crates instead of overfilled sacks where possible. Keep fruit shaded and move it quickly to market.','ধরাধরির ক্ষতি কমান','সম্ভব হলে অতিরিক্ত ভরা বস্তার বদলে পরিষ্কার বাতাস চলাচলকারী ক্রেট ব্যবহার করুন। ফল ছায়ায় রাখুন ও দ্রুত বাজারে নিন।'],
        ['Calculate net return','Record seedling, fertilizer, support, labour, packaging, transport and rejected-fruit costs. Compare buyers by net payment, not headline price alone.','নিট আয় হিসাব করুন','চারা, সার, খুঁটি, শ্রম, প্যাকেট, পরিবহন ও বাতিল ফলের খরচ লিখুন। শুধু ঘোষিত দাম নয়, সব খরচ বাদে নিট পাওনা তুলনা করুন।']
      ]}
    ]
  }
];

const sources = [
  {id:'barc',name:'BARC Agri-Advisory & Crop Zoning Portal',nameBn:'বিএআরসি কৃষি পরামর্শ ও ক্রপ জোনিং',detail:'Crop suitability, soil health, season-wise crop choice, production technology and location-based fertilizer recommendations.',detailBn:'ফসলের উপযোগিতা, মাটির স্বাস্থ্য, মৌসুমভিত্তিক ফসল নির্বাচন, উৎপাদন প্রযুক্তি ও এলাকাভিত্তিক সার সুপারিশ।',url:'https://portal.cropzoning.gov.bd/'},
  {id:'brri',name:'BRRI Rice Knowledge Bank',nameBn:'ব্রি ধান জ্ঞানভান্ডার',detail:'Rice cultivation, Boro/Aman/Aus varieties, soil and fertilizer, water management, insects and disease management.',detailBn:'ধান চাষ, বোরো/আমন/আউশের জাত, মাটি ও সার, পানি ব্যবস্থাপনা, পোকা ও রোগ ব্যবস্থাপনা।',url:'https://www.knowledgebank-brri.org/'},
  {id:'krishi-batayan',name:'Krishi Batayan',nameBn:'কৃষি বাতায়ন',detail:'Government agricultural information and farmer support reference. This project does not claim a live API connection.',detailBn:'সরকারি কৃষি তথ্য ও কৃষক সহায়তার তথ্যসূত্র। এই প্রকল্প সরাসরি API সংযোগের দাবি করছে না।',url:'https://krishi.gov.bd/'},
  {id:'ekrishi',name:'eKrishiBD',nameBn:'ই-কৃষি বিডি',detail:'Agricultural digital-farming and market-connectivity reference. No public API contract was verified for this integration.',detailBn:'ডিজিটাল কৃষি ও বাজার সংযোগের তথ্যসূত্র। এই সংযোগের জন্য প্রকাশ্য API চুক্তি যাচাই করা যায়নি।',url:'https://ekrishibd.com/'}
];

function getKnowledge(cropId) {
  if (!cropId || cropId === 'all') return { crops, sources, integration: 'curated-local-content' };
  const crop = crops.find(c => c.id === cropId || c.names.some(n => n.toLowerCase() === String(cropId).toLowerCase()));
  return crop ? { crop, sources, integration: 'curated-local-content' } : null;
}
module.exports = { crops, sources, getKnowledge };
