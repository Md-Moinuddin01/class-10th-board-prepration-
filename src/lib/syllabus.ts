export interface SubjectDef {
  id: string;
  name_en: string;
  name_hi: string;
  book_en: string;
  book_hi: string;
  sort_order: number;
  is_elective_pair?: number;
}

export interface ChapterDef {
  id: string;
  subject_id: string;
  section_en: string;
  section_hi: string;
  chapter_number: number;
  title_en: string;
  title_hi: string;
  sort_order: number;
}

export const BSEB_SUBJECTS: SubjectDef[] = [
  {
    id: "math",
    name_en: "Mathematics",
    name_hi: "गणित",
    book_en: "BTBC Ganit (Class 10)",
    book_hi: "बीटीबीसी गणित (कक्षा 10)",
    sort_order: 1,
  },
  {
    id: "science",
    name_en: "Science",
    name_hi: "विज्ञान",
    book_en: "BTBC Vigyan (Physics, Chemistry, Biology)",
    book_hi: "बीटीबीसी विज्ञान (भौतिकी, रसायन, जीवविज्ञान)",
    sort_order: 2,
  },
  {
    id: "social-science",
    name_en: "Social Science",
    name_hi: "सामाजिक विज्ञान",
    book_en: "History, Geography, Civics, Economics & Disaster Mgmt",
    book_hi: "इतिहास, भूगोल, राजनीति, अर्थशास्त्र एवं आपदा प्रबंधन",
    sort_order: 3,
  },
  {
    id: "hindi",
    name_en: "Hindi",
    name_hi: "हिन्दी",
    book_en: "Godhuli Bhag-2 & Varnika Bhag-2",
    book_hi: "गोधूलि भाग-2 एवं वर्णिका भाग-2",
    sort_order: 4,
  },
  {
    id: "english",
    name_en: "English",
    name_hi: "अंग्रेजी",
    book_en: "Panorama Part-2 (Prose & Poetry)",
    book_hi: "पैनोरमा भाग-2 (गद्य एवं पद्य)",
    sort_order: 5,
  },
  {
    id: "sanskrit",
    name_en: "Sanskrit",
    name_hi: "संस्कृत",
    book_en: "Piyusham Dwitiya Bhag",
    book_hi: "पीयूषम् द्वितीयो भागः",
    sort_order: 6,
    is_elective_pair: 1,
  },
  {
    id: "urdu",
    name_en: "Urdu",
    name_hi: "उर्दू",
    book_en: "Darakhshan Part-2 & Roshni Part-2",
    book_hi: "दरख़्शाँ भाग-2 एवं रोशनी भाग-2",
    sort_order: 7,
    is_elective_pair: 1,
  },
];

function makeChapters(
  subject_id: string,
  section_en: string,
  section_hi: string,
  startOrder: number,
  items: Array<[number, string, string]>
): ChapterDef[] {
  return items.map(([num, title_en, title_hi], idx) => ({
    id: `${subject_id}-${section_en.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "main"}-ch-${num}`.replace(
      /--+/g,
      "-"
    ),
    subject_id,
    section_en,
    section_hi,
    chapter_number: num,
    title_en,
    title_hi,
    sort_order: startOrder + idx,
  }));
}

export const BSEB_CHAPTERS: ChapterDef[] = [
  // 1. MATHEMATICS (15 chapters)
  ...makeChapters("math", "Core", "मुख्य", 1, [
    [1, "Real Numbers", "वास्तविक संख्याएँ"],
    [2, "Polynomials", "बहुपद"],
    [3, "Pair of Linear Equations in Two Variables", "दो चर वाले रैखिक समीकरण युग्म"],
    [4, "Quadratic Equations", "द्विघात समीकरण"],
    [5, "Arithmetic Progressions", "समांतर श्रेढ़ी"],
    [6, "Triangles", "त्रिभुज"],
    [7, "Coordinate Geometry", "निर्देशांक ज्यामिति"],
    [8, "Introduction to Trigonometry", "त्रिकोणमिति का परिचय"],
    [9, "Some Applications of Trigonometry", "त्रिकोणमिति के कुछ अनुप्रयोग"],
    [10, "Circles", "वृत्त"],
    [11, "Constructions", "रचनाएँ"],
    [12, "Areas Related to Circles", "वृत्तों से संबंधित क्षेत्रफल"],
    [13, "Surface Areas and Volumes", "पृष्ठीय क्षेत्रफल और आयतन"],
    [14, "Statistics", "सांख्यिकी"],
    [15, "Probability", "प्रायिकता"],
  ]),

  // 2. SCIENCE (16 chapters)
  ...makeChapters("science", "Chemistry", "रसायन शास्त्र", 1, [
    [1, "Chemical Reactions and Equations", "रासायनिक अभिक्रियाएँ एवं समीकरण"],
    [2, "Acids, Bases and Salts", "अम्ल, क्षारक एवं लवण"],
    [3, "Metals and Non-metals", "धातु एवं अधातु"],
    [4, "Carbon and its Compounds", "कार्बन एवं इसके यौगिक"],
    [5, "Periodic Classification of Elements", "तत्वों का आवर्त वर्गीकरण"],
  ]),
  ...makeChapters("science", "Biology", "जीव विज्ञान", 6, [
    [6, "Life Processes", "जैव प्रक्रम"],
    [7, "Control and Coordination", "नियंत्रण एवं समन्वय"],
    [8, "How do Organisms Reproduce?", "जीव जनन कैसे करते हैं?"],
    [9, "Heredity and Evolution", "आनुवंशिकता एवं जैव विकास"],
  ]),
  ...makeChapters("science", "Physics & Environment", "भौतिकी एवं पर्यावरण", 10, [
    [10, "Light – Reflection and Refraction", "प्रकाश - परावर्तन तथा अपवर्तन"],
    [11, "The Human Eye and the Colourful World", "मानव नेत्र तथा रंगबिरंगा संसार"],
    [12, "Electricity", "विद्युत"],
    [13, "Magnetic Effects of Electric Current", "विद्युत धारा के चुंबकीय प्रभाव"],
    [14, "Sources of Energy", "ऊर्जा के स्रोत"],
    [15, "Our Environment", "हमारा पर्यावरण"],
    [16, "Management of Natural Resources", "प्राकृतिक संसाधनों का प्रबंधन"],
  ]),

  // 3. SOCIAL SCIENCE (32 chapters across 5 BTBC books/units)
  ...makeChapters("social-science", "History", "इतिहास (इतिहास की दुनिया भाग-2)", 1, [
    [1, "Nationalism in Europe", "यूरोप में राष्ट्रवाद"],
    [2, "Socialism and Communism", "समाजवाद एवं साम्यवाद"],
    [3, "Nationalist Movement in Indo-China", "हिन्द-चीन में राष्ट्रवादी आंदोलन"],
    [4, "Nationalism in India", "भारत में राष्ट्रवाद"],
    [5, "Economy and Livelihood", "अर्थव्यवस्था और आजीविका"],
    [6, "Urbanisation and Urban Life", "शहरीकरण एवं शहरी जीवन"],
    [7, "Trade and Globalisation", "व्यापार और भूमंडलीकरण"],
    [8, "Press, Culture and Nationalism", "प्रेस, संस्कृति एवं राष्ट्रवाद"],
  ]),
  ...makeChapters("social-science", "Geography", "भूगोल (भारत: संसाधन एवं उपयोग)", 9, [
    [1, "India: Resources and Utilisation", "भारत : संसाधन एवं उपयोग"],
    [2, "Agriculture", "कृषि"],
    [3, "Manufacturing Industries", "निर्माण उद्योग"],
    [4, "Transport, Communication and Trade", "परिवहन, संचार एवं व्यापार"],
    [5, "Bihar: Agriculture and Forest Resources", "बिहार : कृषि एवं वन संसाधन"],
    [6, "Map Study (Topographical Maps)", "मानचित्र अध्ययन (उच्चावच निरूपण)"],
  ]),
  ...makeChapters("social-science", "Civics", "नागरिक शास्त्र (लोकतांत्रिक राजनीति-2)", 15, [
    [1, "Power Sharing in Democracy", "लोकतंत्र में सत्ता की साझेदारी"],
    [2, "Working of Power Sharing", "सत्ता में साझेदारी की कार्यप्रणाली"],
    [3, "Competition and Struggle in Democracy", "लोकतंत्र में प्रतिस्पर्धा एवं संघर्ष"],
    [4, "Outcomes of Democracy", "लोकतंत्र की उपलब्धियाँ"],
    [5, "Challenges to Democracy", "लोकतंत्र की चुनौतियाँ"],
  ]),
  ...makeChapters("social-science", "Economics", "अर्थशास्त्र (हमारी अर्थव्यवस्था-2)", 20, [
    [1, "Economy and History of its Development", "अर्थव्यवस्था एवं इसके विकास का इतिहास"],
    [2, "State and National Income", "राज्य एवं राष्ट्र की आय"],
    [3, "Money, Savings and Credit", "मुद्रा, बचत एवं साख"],
    [4, "Our Financial Institutions", "हमारी वित्तीय संस्थाएँ"],
    [5, "Employment and Services", "रोजगार एवं सेवाएँ"],
    [6, "Globalisation", "वैश्वीकरण"],
    [7, "Consumer Awareness and Protection", "उपभोक्ता जागरण एवं संरक्षण"],
  ]),
  ...makeChapters("social-science", "Disaster Management", "आपदा प्रबंधन", 27, [
    [1, "Natural Disasters: An Introduction", "प्राकृतिक आपदा : एक परिचय"],
    [2, "Flood and Drought Management", "प्राकृतिक आपदा एवं प्रबंधन : बाढ़ और सुखाड़"],
    [3, "Earthquake and Tsunami Management", "प्राकृतिक आपदा एवं प्रबंधन : भूकंप एवं सुनामी"],
    [4, "Life-Saving Emergency Management", "जीवन रक्षक आकस्मिक प्रबंधन"],
    [5, "Alternative Communication During Disaster", "आपदा काल में वैकल्पिक संचार व्यवस्था"],
    [6, "Disaster and Co-existence", "आपदा और सह-अस्तित्व"],
  ]),

  // 4. HINDI (Godhuli Bhag-2 Prose + Poetry, Varnika Bhag-2)
  ...makeChapters("hindi", "Godhuli Prose", "गोधूलि भाग-2 (गद्य खंड)", 1, [
    [1, "Shram Vibhajan aur Jati Pratha (Ambedkar)", "श्रम विभाजन और जाति प्रथा (भीमराव अंबेडकर)"],
    [2, "Vish ke Dant (Nalin Vilochan Sharma)", "विष के दाँत (नलिन विलोचन शर्मा)"],
    [3, "Bharat se Hum Kya Seekhen (Max Muller)", "भारत से हम क्या सीखें (मैक्समूलर)"],
    [4, "Nakhun Kyon Badhte Hain (Hazari Prasad Dwivedi)", "नाखून क्यों बढ़ते हैं (हजारी प्रसाद द्विवेदी)"],
    [5, "Nagari Lipi (Gunakar Mule)", "नागरी लिपि (गुणाकर मुले)"],
    [6, "Bahadur (Amarkant)", "बहादुर (अमरकांत)"],
    [7, "Parampara ka Mulyankan (Ramvilas Sharma)", "परंपरा का मूल्यांकन (रामविलास शर्मा)"],
    [8, "Jit-Jit Main Nirkhat Hoon (Pt. Birju Maharaj)", "जित-जित मैं निरखत हूँ (पं. बिरजू महाराज)"],
    [9, "Avignon (Ashok Vajpeyi)", "आविन्यों (अशोक वाजपेयी)"],
    [10, "Machhli (Vinod Kumar Shukla)", "मछली (विनोद कुमार शुक्ल)"],
    [11, "Naubatkhane Mein Ibadat (Yatindra Mishra)", "नौबतखाने में इबादत (यतींद्र मिश्र)"],
    [12, "Shiksha aur Sanskriti (Mahatma Gandhi)", "शिक्षा और संस्कृति (महात्मा गांधी)"],
  ]),
  ...makeChapters("hindi", "Godhuli Poetry", "गोधूलि भाग-2 (काव्य खंड)", 13, [
    [1, "Ram Binu Birthe Jagi Janma (Guru Nanak)", "राम बिनु बिरथे जगि जनमा (गुरु नानक)"],
    [2, "Prem Ayani Shri Radhika (Raskhan)", "प्रेम-अयनि श्री राधिका (रसखान)"],
    [3, "Ati Sudho Saneh ko Marag Hai (Ghananand)", "अति सूधो सनेह को मारग है (घनानंद)"],
    [4, "Swadeshi (Premghan)", "स्वदेशी (प्रेमघन)"],
    [5, "Bharat Mata (Sumitranandan Pant)", "भारतमाता (सुमित्रानंदन पंत)"],
    [6, "Jantantra ka Janam (Dinkar)", "जनतंत्र का जन्म (रामधारी सिंह 'दिनकर')"],
    [7, "Hiroshima (Agyeya)", "हिरोशिमा (अज्ञेय)"],
    [8, "Ek Vriksh ki Hatya (Kunwar Narayan)", "एक वृक्ष की हत्या (कुँवर नारायण)"],
    [9, "Hamari Neend (Viren Dangwal)", "हमारी नींद (वीरेन डंगवाल)"],
    [10, "Akshar Gyan (Anamika)", "अक्षर ज्ञान (अनामिका)"],
    [11, "Lautkar Aaunga Phir (Jibanananda Das)", "लौटकर आऊँगा फिर (जीवनानंद दास)"],
    [12, "Mere Bina Tum Prabhu (Rainer Maria Rilke)", "मेरे बिना तुम प्रभु (रेनर मारिया रिल्के)"],
  ]),
  ...makeChapters("hindi", "Varnika", "वर्णिका भाग-2", 25, [
    [1, "Dahi Wali Mangamma (Srinivas)", "दही वाली मंगम्मा (श्रीनिवास)"],
    [2, "Dhahte Vishwas (Satkori Hota)", "ढहते विश्वास (सातकोड़ी होता)"],
    [3, "Maa (Ishwar Petlikar)", "माँ (ईश्वर पेटलीकर)"],
    [4, "Nagar (Sujata)", "नगर (सुजाता)"],
    [5, "Dharti Kab Tak Ghumegi (Sawar Daiya)", "धरती कब तक घूमेगी (साँवर दइया)"],
  ]),

  // 5. ENGLISH (Panorama Part-2: 8 Prose + 8 Poetry)
  ...makeChapters("english", "Prose", "गद्य (Prose)", 1, [
    [1, "The Pace for Living (R.C. Hutchinson)", "द पेस फॉर लिविंग (आर. सी. हचिन्सन)"],
    [2, "Me and the Ecology Bit (Joan Lexau)", "मी एंड द इकोलॉजी बिट (जोन लेक्साउ)"],
    [3, "Gillu (Mahadevi Verma)", "गिल्लू (महादेवी वर्मा)"],
    [4, "What Is Wrong With Indian Films (Satyajit Ray)", "व्हाट इज़ रॉन्ग विद इंडियन फिल्म्स (सत्यजीत राय)"],
    [5, "Acceptance Speech (Aung San Suu Kyi)", "एक्सेप्टेंस स्पीच (आंग सान सू की)"],
    [6, "Once Upon a Time (Toni Morrison)", "वन्स अपॉन ए टाइम (टोनी मॉरिसन)"],
    [7, "The Unity of Indian Culture (Humayun Kabir)", "द यूनिटी ऑफ इंडियन कल्चर (हुमायूँ कबीर)"],
    [8, "Little Girls Wiser Than Men (Leo Tolstoy)", "लिटिल गर्ल्स वाइज़र दैन मेन (लियो टॉल्स्टॉय)"],
  ]),
  ...makeChapters("english", "Poetry", "पद्य (Poetry)", 9, [
    [1, "God Made the Country (William Cowper)", "गॉड मेड द कंट्री (विलियम काउपर्स)"],
    [2, "Ode on Solitude (Alexander Pope)", "ओड ऑन सॉलिट्यूड (अलेक्जेंडर पोप)"],
    [3, "Polythene Bag (Durga Prasad Panda)", "पॉलीथीन बैग (दुर्गा प्रसाद पंडा)"],
    [4, "Thinner Than a Crescent (Vidyapati)", "थिनर दैन ए क्रेसेंट (विद्यापति)"],
    [5, "The Empty Heart (Periasamy Thooran)", "द एम्प्टी हार्ट (पेरियासामी थूरन)"],
    [6, "Koel (Puran Singh)", "कोयल (पूरन सिंह)"],
    [7, "The Sleeping Porter (Laxmi Prasad Devkota)", "द स्लीपिंग पोर्टर (लक्ष्मी प्रसाद देवकोटा)"],
    [8, "Martha (Walter de la Mare)", "मार्था (वाल्टर डी ला मेयर)"],
  ]),

  // 6. SANSKRIT (Piyusham Dwitiya Bhag: 14 chapters)
  ...makeChapters("sanskrit", "Piyusham", "पीयूषम् द्वितीयो भागः", 1, [
    [1, "Mangalam", "मङ्गलम्"],
    [2, "Pataliputra Vaibhavam", "पाटलिपुत्रवैभवम्"],
    [3, "Alasakatha", "अलसकथा"],
    [4, "Sanskrit Sahitye Lekhikah", "संस्कृतसाहित्ये लेखिकाः"],
    [5, "Bharatamahima", "भारतमहिमा"],
    [6, "Bharatiya Sanskarah", "भारतीयसंस्काराः"],
    [7, "Nitishlokah", "नीतिश्लोकाः"],
    [8, "Karmveer Katha", "कर्मवीरकथा"],
    [9, "Swami Dayanandah", "स्वामी दयानन्दः"],
    [10, "Mandakini Varnanam", "मन्दाकिनीवर्णनम्"],
    [11, "Vyaghra Pathik Katha", "व्याघ्रपथिककथा"],
    [12, "Karnasya Danveerta", "कर्णस्य दानवीरता"],
    [13, "Vishwashantih", "विश्वशान्तिः"],
    [14, "Shastrakarah", "शास्त्रकाराः"],
  ]),

  // 7. URDU (Darakhshan Part-2 & Roshni Part-2)
  ...makeChapters("urdu", "Darakhshan Prose", "दरख़्शाँ भाग-2 (नस्र)", 1, [
    [1, "Hamd: Khuda-e-Azz-o-Jal (Shabnam Kamali)", "हम्द: ख़ुदा-ए-अज़्ज़ो-जल (शबनम कमाली)"],
    [2, "Bhabhi Jaan (Suhail Azimabadi)", "भाभी जान (सुहैल अज़ीमाबादी)"],
    [3, "Farar (Dr. Mohammad Mohsin)", "फ़रार (डॉ. मोहम्मद मोहसिन)"],
    [4, "Kati Hui Shakh (Qamar Jahan)", "कटी हुई शाख़ (क़मर जहाँ)"],
    [5, "Ashiyana (Nigar Azeem)", "आशियाना (निगार अज़ीम)"],
    [6, "Global Warming", "ग्लोबल वार्मिंग (आलमी हिद्दत)"],
    [7, "Riya (Sir Syed Ahmed Khan)", "रिया (सर सैयद अहमद ख़ाँ)"],
    [8, "Adab ki Pehchaan (Dr. Abdul Moghni)", "अदब की पहचान (डॉ. अब्दुल मुग़नी)"],
    [9, "Dr. Bhimrao Ambedkar", "डॉ. भीमराव अंबेडकर"],
    [10, "Urdu Drama aur Agha Hashr", "उर्दू ड्रामा और आग़ा हश्र"],
    [11, "Aryabhata aur Taregna", "आर्यभट्ट और तरेगना"],
    [12, "Fehmida aur Hamida ki Guftagu (Nazir Ahmed)", "फ़हमीदा और हमीदा की गुफ़्तगू"],
    [13, "Mukatib-e-Ghalib & Makatib-e-Shahbaz", "मक़ातीब-ए-ग़ालिब व शाहबाज़"],
    [14, "Rajinder Singh Bedi se Interview", "राजिंदर सिंह बेदी से इंटरव्यू"],
  ]),
  ...makeChapters("urdu", "Darakhshan Poetry & Roshni", "दरख़्शाँ (नज़्म व ग़ज़ल) एवं रोशनी", 15, [
    [15, "Manazir-e-Fitrat & India Gate (Chakbast / Jagannath Azad)", "मनाज़िर-ए-फ़ितरत व इंडिया गेट"],
    [16, "Hum Naujawan Hain & Bijli ka Khambha", "हम नौजवान हैं व बिजली का खंभा"],
    [17, "Khada Dinner & Marsiya (Ghalib)", "खड़ा डिनर व मर्सिया"],
    [18, "Masnavi (Zahr-e-Ishq / Gulzar-e-Naseem)", "मसनवी (ज़ह्र-ए-इश्क़ / गुलज़ार-ए-नसीम)"],
    [19, "Ghazaliyat (Mubarak Azimabadi, Ahmed Faraz, Parveen Shakir)", "ग़ज़लियात"],
    [20, "Roshni Supplementary (Second Hand, Arjun, etc.)", "रोशनी (पूरक पुस्तक)"],
  ]),
];

export interface OfficialExamSlot {
  subject_id: string;
  subject_label_en: string;
  subject_label_hi: string;
  exam_date: string;
  shift: "First Shift" | "Second Shift";
  start_time: string;
  end_time: string;
  notes: string;
}

// Official BSEB Matric 2027 Theory Exam Schedule (17-26 Feb 2027)
// Editable by students if they are in First or Second shift, with reference notes.
export const OFFICIAL_BSEB_2027_SCHEDULE: OfficialExamSlot[] = [
  {
    subject_id: "hindi",
    subject_label_en: "Mother Tongue (Hindi / Urdu / Maithili)",
    subject_label_hi: "मातृभाषा (हिन्दी / उर्दू / मैथिली)",
    exam_date: "2027-02-17",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "Verify your Admit Card for First Shift (9:30 AM) or Second Shift (2:00 PM).",
  },
  {
    subject_id: "math",
    subject_label_en: "Mathematics",
    subject_label_hi: "गणित",
    exam_date: "2027-02-18",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "15 min cool-off time included. Check shift on BSEB Admit Card.",
  },
  {
    subject_id: "sanskrit",
    subject_label_en: "Second Indian Language (Sanskrit / Non-Hindi / Arabic)",
    subject_label_hi: "द्वितीय भारतीय भाषा (संस्कृत / अहिंदी / अरबी)",
    exam_date: "2027-02-19",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "Verify your chosen 2nd language & shift on Admit Card.",
  },
  {
    subject_id: "social-science",
    subject_label_en: "Social Science",
    subject_label_hi: "सामाजिक विज्ञान",
    exam_date: "2027-02-22",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "Includes History, Geography, Civics, Economics & Disaster Management.",
  },
  {
    subject_id: "science",
    subject_label_en: "Science",
    subject_label_hi: "विज्ञान",
    exam_date: "2027-02-23",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "Theory paper (80 marks; 20 marks internal/practical in Jan 2027).",
  },
  {
    subject_id: "english",
    subject_label_en: "English (General)",
    subject_label_hi: "अंग्रेजी (सामान्य)",
    exam_date: "2027-02-24",
    shift: "First Shift",
    start_time: "09:30",
    end_time: "12:45",
    notes: "Compulsory English paper.",
  },
];
