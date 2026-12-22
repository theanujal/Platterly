# Caterly glossary

The kitchen and status words every catalog must use the same way. The catalogs (`te.json`, `kn.json`, `ta.json`, `ml.json`, `hi.json`) follow this table. Change a word here first, then in every catalog.

**Status: every row is a draft by Claude (languages plan L1, 2026-12-02) and needs review by a native speaker who works in catering. No language is offered to live kitchens until its review is done (`READY` in `index.ts`).**

Brand and product names stay in Latin script in every language: Caterly, Platterly, Platterly Store, Store, UPI, PNG, JPG, WebP.

| Term | en | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|---|
| Kitchen | Kitchen | కిచెన్ | ಅಡುಗೆಮನೆ | சமையலறை | അടുക്കള | किचन | te and hi use the English loanword that catering teams say; kn, ta and ml the native word. Draft, needs native review. |
| Order | Order | ఆర్డర్ | ಆರ್ಡರ್ | ஆர்டர் | ഓർഡർ | ऑर्डर | Loanword in all five. Draft, needs native review. |
| Menu | Menu | మెనూ | ಮೆನು | மெனு | മെനു | मेन्यू | Loanword. Draft, needs native review. |
| Dashboard | Dashboard | డాష్‌బోర్డ్ | ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ | டாஷ்போர்டு | ഡാഷ്ബോർഡ് | डैशबोर्ड | Loanword. Draft, needs native review. |
| Customer | Customer | కస్టమర్ | ಗ್ರಾಹಕ | வாடிக்கையாளர் | ഉപഭോക്താവ് | ग्राहक | Draft, needs native review. |
| Order: Pending Review | Pending Review | సమీక్ష పెండింగ్ | ಪರಿಶೀಲನೆ ಬಾಕಿ | மதிப்பாய்வு நிலுவையில் | അവലോകനം ബാക്കി | समीक्षा बाकी | `orderStatus.PENDING_REVIEW`. Draft, needs native review. |
| Order: Awaiting Customer Approval | Awaiting Customer Approval | కస్టమర్ ఆమోదం కోసం వేచి ఉంది | ಗ್ರಾಹಕರ ಅನುಮೋದನೆಗೆ ಕಾಯುತ್ತಿದೆ | வாடிக்கையாளர் ஒப்புதலுக்குக் காத்திருக்கிறது | ഉപഭോക്താവിന്റെ അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു | ग्राहक की मंज़ूरी का इंतज़ार | Same words as menu `SENT_TO_CUSTOMER`. Long in ta and ml: watch badges at 375 px. Draft, needs native review. |
| Order: Approved | Approved | ఆమోదించబడింది | ಅನುಮೋದಿಸಲಾಗಿದೆ | ஒப்புதல் அளிக்கப்பட்டது | അംഗീകരിച്ചു | मंज़ूर | Draft, needs native review. |
| Order: Sent to Kitchen | Sent to Kitchen | కిచెన్‌కు పంపబడింది | ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ | சமையலறைக்கு அனுப்பப்பட்டது | അടുക്കളയിലേക്ക് അയച്ചു | किचन को भेजा गया | Draft, needs native review. |
| Order: Completed | Completed | పూర్తయింది | ಪೂರ್ಣಗೊಂಡಿದೆ | முடிந்தது | പൂർത്തിയായി | पूरा हुआ | Draft, needs native review. |
| Order: Rejected / Cancelled | Rejected / Cancelled | తిరస్కరించబడింది / రద్దు | ತಿರಸ್ಕರಿಸಲಾಗಿದೆ / ರದ್ದು | நிராகரிக்கப்பட்டது / ரத்து | നിരസിച്ചു / റദ്ദാക്കി | अस्वीकृत / रद्द | Draft, needs native review. |
| Kitchen: Pending | Pending | పెండింగ్ | ಬಾಕಿ | நிலுவையில் | ബാക്കി | बाकी | Kitchen stage: not started yet. Draft, needs native review. |
| Kitchen: In Preparation | In Preparation | తయారవుతోంది | ತಯಾರಿಯಲ್ಲಿದೆ | தயாராகிறது | തയ്യാറാക്കുന്നു | तैयारी में | Draft, needs native review. |
| Kitchen: Ready | Ready | సిద్ధం | ಸಿದ್ಧ | தயார் | തയ്യാർ | तैयार | Draft, needs native review. |
| Kitchen: Delivered | Delivered | డెలివరీ అయింది | ತಲುಪಿಸಲಾಗಿದೆ | வழங்கப்பட்டது | എത്തിച്ചു | डिलीवर हुआ | Draft, needs native review. |
| Kitchen: Cancelled | Cancelled | రద్దు | ರದ್ದು | ரத்து | റദ്ദാക്കി | रद्द | Draft, needs native review. |
| Menu: Needs Review | Needs Review | సమీక్ష అవసరం | ಪರಿಶೀಲನೆ ಅಗತ್ಯ | மதிப்பாய்வு தேவை | അവലോകനം ആവശ്യം | समीक्षा ज़रूरी | `menuApprovalStatus.DRAFT`. Draft, needs native review. |
| Menu: Awaiting Customer Approval | Awaiting Customer Approval | కస్టమర్ ఆమోదం కోసం వేచి ఉంది | ಗ್ರಾಹಕರ ಅನುಮೋದನೆಗೆ ಕಾಯುತ್ತಿದೆ | வாடிக்கையாளர் ஒப்புதலுக்குக் காத்திருக்கிறது | ഉപഭോക്താവിന്റെ അംഗീകാരത്തിനായി കാത്തിരിക്കുന്നു | ग्राहक की मंज़ूरी का इंतज़ार | Draft, needs native review. |
| Menu: Customer Reviewing | Customer Reviewing | కస్టమర్ చూస్తున్నారు | ಗ್ರಾಹಕರು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ | வாடிக்கையாளர் பார்க்கிறார் | ഉപഭോക്താവ് പരിശോധിക്കുന്നു | ग्राहक देख रहे हैं | Draft, needs native review. |
| Menu: Changes Requested | Changes Requested | మార్పులు అడిగారు | ಬದಲಾವಣೆಗಳನ್ನು ಕೇಳಲಾಗಿದೆ | மாற்றங்கள் கோரப்பட்டன | മാറ്റങ്ങൾ ആവശ്യപ്പെട്ടു | बदलाव माँगे गए | Draft, needs native review. |
| Menu: Customer Approved | Customer Approved | కస్టమర్ ఆమోదించారు | ಗ್ರಾಹಕರು ಅನುಮೋದಿಸಿದ್ದಾರೆ | வாடிக்கையாளர் ஒப்புக்கொண்டார் | ഉപഭോക്താവ് അംഗീകരിച്ചു | ग्राहक ने मंज़ूर किया | Draft, needs native review. |
| Menu: Approved & Sent to Kitchen | Approved & Sent to Kitchen | ఆమోదించి కిచెన్‌కు పంపబడింది | ಅನುಮೋದಿಸಿ ಅಡುಗೆಮನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ | ஒப்புதலுடன் சமையலறைக்கு அனுப்பப்பட்டது | അംഗീകരിച്ച് അടുക്കളയിലേക്ക് അയച്ചു | मंज़ूर और किचन को भेजा गया | `FINAL_LOCKED`. Draft, needs native review. |

## App terms (languages plan L3, 2026-12-02)

Added from the five drafting agents' notes when the app catalogs were drafted. Every row is a draft by Claude and needs native review, like the table above.

| Key | en | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|---|
| `mealType.BREAKFAST` | Breakfast | బ్రేక్‌ఫాస్ట్ | ಬೆಳಗಿನ ತಿಂಡಿ | காலை உணவு | പ്രഭാതഭക്ഷണം | नाश्ता | te uses English loanwords for meals (బ్రేక్‌ఫాస్ట్, లంచ్, డిన్నర్), not the native words. |
| `mealType.LUNCH` | Lunch | లంచ్ | ಮಧ್ಯಾಹ್ನದ ಊಟ | மதிய உணவு | ഉച്ചഭക്ഷണം | दोपहर का खाना |  |
| `mealType.HITEA` | Hi-Tea | హై-టీ | ಹೈ-ಟೀ | ஹை-டீ | ഹൈ-ടീ | हाई-टी |  |
| `mealType.DINNER` | Dinner | డిన్నర్ | ರಾತ್ರಿ ಊಟ | இரவு உணவு | അത്താഴം | रात का खाना |  |
| `mealType.OTHER` | Other | ఇతర | ಇತರೆ | மற்றவை | മറ്റുള്ളവ | अन्य |  |
| `roles.owner` | Owner | యజమాని | ಮಾಲೀಕ | உரிமையாளர் | ഉടമ | मालिक |  |
| `roles.manager` | Manager | మేనేజర్ | ಮ್ಯಾನೇಜರ್ | மேலாளர் | മാനേജർ | मैनेजर |  |
| `roles.staff` | Staff | సిబ్బంది | ಸಿಬ್ಬಂದಿ | பணியாளர் | സ്റ്റാഫ് | स्टाफ़ |  |
| `roles.kitchen` | Kitchen | కిచెన్ | ಅಡುಗೆಮನೆ | சமையலறை | അടുക്കള | किचन |  |
| `roles.inventoryTeam` | Inventory team | ఇన్వెంటరీ బృందం | ದಾಸ್ತಾನು ತಂಡ | இருப்புக் குழு | ഇൻവെന്ററി ടീം | इन्वेंटरी टीम |  |
| `roles.accounts` | Accounts | అకౌంట్స్ | ಲೆಕ್ಕಪತ್ರ | கணக்குகள் | അക്കൗണ്ട്സ് | अकाउंट्स | kn ಲೆಕ್ಕಪತ್ರ (bookkeeping), not a loanword. |
| `roles.salesEvents` | Sales & events | అమ్మకాలు & ఈవెంట్‌లు | ಮಾರಾಟ & ಈವೆಂಟ್‌ಗಳು | விற்பனை & நிகழ்வுகள் | സെയിൽസ് & ഇവന്റുകൾ | सेल्स और इवेंट |  |
| `staffDuty.KITCHEN` | Cooking | వంట | ಅಡುಗೆ | சமையல் | പാചകം | खाना बनाना |  |
| `staffDuty.SERVING` | Serving | వడ్డన | ಬಡಿಸುವುದು | பரிமாறுதல் | വിളമ്പൽ | परोसना |  |
| `staffDuty.SETUP` | Setup | సెటప్ | ಸಿದ್ಧತೆ | ஏற்பாடு | സജ്ജീകരണം | सेटअप |  |
| `staffDuty.EVENT_MANAGER` | Event Manager | ఈవెంట్ మేనేజర్ | ಈವೆಂಟ್ ಮ್ಯಾನೇಜರ್ | நிகழ்வு மேலாளர் | ഇവന്റ് മാനേജർ | इवेंट मैनेजर |  |
| `staffDuty.DELIVERY` | Delivery | డెలివరీ | ಡೆಲಿವರಿ | டெலிவரி | ഡെലിവറി | डिलीवरी |  |
| `staffDuty.STORE` | Store | స్టోర్ | ಸ್ಟೋರ್ | ஸ்டோர் | സ്റ്റോർ | स्टोर |  |
| `paymentStatus.UNPAID` | Unpaid | చెల్లించలేదు | ಪಾವತಿಸಿಲ್ಲ | செலுத்தப்படவில்லை | അടച്ചിട്ടില്ല | भुगतान बाकी |  |
| `paymentStatus.PARTIALLY_PAID` | Partially Paid | కొంత చెల్లించారు | ಭಾಗಶಃ ಪಾವತಿ | பகுதி செலுத்தப்பட்டது | ഭാഗികമായി അടച്ചു | आंशिक भुगतान |  |
| `paymentStatus.PAID` | Paid | చెల్లించారు | ಪಾವತಿಸಲಾಗಿದೆ | செலுத்தப்பட்டது | അടച്ചു | भुगतान हुआ |  |
| `paymentType.ADVANCE` | Advance | అడ్వాన్స్ | ಮುಂಗಡ | முன்பணம் | അഡ്വാൻസ് | एडवांस |  |
| `paymentType.PARTIAL` | Partial | కొంత | ಭಾಗಶಃ | பகுதி | ഭാഗികം | आंशिक |  |
| `paymentType.FINAL` | Final | చివరి | ಅಂತಿಮ | இறுதி | അന്തിമം | फ़ाइनल |  |
| `paymentMethod.CARD` | Card | కార్డ్ | ಕಾರ್ಡ್ | கார்டு | കാർഡ് | कार्ड |  |
| `paymentMethod.NET_BANKING` | Net Banking | నెట్ బ్యాంకింగ్ | ನೆಟ್ ಬ್ಯಾಂಕಿಂಗ್ | நெட் பேங்கிங் | നെറ്റ് ബാങ്കിംഗ് | नेट बैंकिंग |  |
| `paymentMethod.CASH` | Cash | నగదు | ನಗದು | ரொக்கம் | ക്യാഷ് | नकद |  |
| `paymentMethod.BANK_TRANSFER` | Bank Transfer | బ్యాంక్ ట్రాన్స్‌ఫర్ | ಬ್ಯಾಂಕ್ ವರ್ಗಾವಣೆ | வங்கிப் பரிமாற்றம் | ബാങ്ക് ട്രാൻസ്ഫർ | बैंक ट्रांसफ़र |  |
| `poStatus.DRAFT` | Draft | డ్రాఫ్ట్ | ಡ್ರಾಫ್ಟ್ | வரைவு | ഡ്രാഫ്റ്റ് | ड्राफ़्ट |  |
| `poStatus.ORDERED` | Ordered | ఆర్డర్ చేశారు | ಆರ್ಡರ್ ಮಾಡಲಾಗಿದೆ | ஆர்டர் செய்யப்பட்டது | ഓർഡർ ചെയ്തു | ऑर्डर किया |  |
| `poStatus.PARTIALLY_RECEIVED` | Partly received | కొంత అందింది | ಭಾಗಶಃ ಬಂದಿದೆ | பகுதி பெறப்பட்டது | ഭാഗികമായി ലഭിച്ചു | कुछ मिला |  |
| `poStatus.RECEIVED` | Received | అందింది | ಬಂದಿದೆ | பெறப்பட்டது | ലഭിച്ചു | मिल गया |  |
| `poStatus.CANCELLED` | Cancelled | రద్దు | ರದ್ದು | ரத்து | റദ്ദാക്കി | रद्द |  |
| `mobile.order.meals` | Meals | భోజనాలు | ಊಟಗಳು | உணவு வேளைகள் | ഭക്ഷണങ്ങൾ | भोजन | ml ഭക്ഷണങ്ങൾ, not മീൽസ് (in Kerala that means a rice lunch). |
| `mobile.stock.ordersTitle` | Purchase orders | కొనుగోలు ఆర్డర్‌లు | ಖರೀದಿ ಆರ್ಡರ್‌ಗಳು | கொள்முதல் ஆர்டர்கள் | പർച്ചേസ് ഓർഡറുകൾ | परचेज़ ऑर्डर | te కొనుగోలు ఆర్డర్ (Purchase order). |
| `shell.nav.invoices` | Invoices | ఇన్‌వాయిస్‌లు | ಇನ್‌ವಾಯ್ಸ್‌ಗಳು | விலைப்பட்டியல்கள் | ഇൻവോയ്സുകൾ | इनवॉइस | ta விலைப்பட்டியல் matches the web nav. |
| `mobile.reports.tabs.storefront` | Storefront | స్టోర్‌ఫ్రంట్ | ಸ್ಟೋರ್‌ಫ್ರಂಟ್ | இணையக் கடை | സ്റ്റോർഫ്രണ്ട് | स्टोरफ़्रंट | ta இணையக் கடை (online shop). |
| `mobile.finance.revenue` | Revenue | ఆదాయం | ಆದಾಯ | வருவாய் | വരുമാനം | आमदनी |  |
| `mobile.finance.profit` | Profit | లాభం | ಲಾಭ | லாபம் | ലാഭം | मुनाफ़ा |  |
| `mobile.finance.margin` | Profit margin | లాభ మార్జిన్ | ಲಾಭಾಂಶ | லாப விகிதம் | ലാഭ മാർജിൻ | मुनाफ़ा मार्जिन |  |
| `mobile.reports.finance.receivables` | Receivables: what customers still owe | రావాల్సినవి: కస్టమర్‌లు ఇంకా చెల్లించాల్సింది | ಬರಬೇಕಾದ ಬಾಕಿ: ಗ್ರಾಹಕರು ಇನ್ನೂ ಕೊಡಬೇಕಾದದ್ದು | வர வேண்டியவை: வாடிக்கையாளர்கள் இன்னும் தர வேண்டியது | കിട്ടാനുള്ളത്: ഉപഭോക്താക്കൾ ഇനിയും നൽകാനുള്ളത് | लेनदारी: ग्राहकों पर अभी बाकी | Only the word before the colon is the term. hi लेनदारी / देनदारी; kn ಬರಬೇಕಾದ / ಕೊಡಬೇಕಾದ ಬಾಕಿ. |
| `mobile.reports.finance.payables` | Payables: what you owe suppliers | చెల్లించాల్సినవి: మీరు సరఫరాదారులకు ఇవ్వాల్సింది | ಕೊಡಬೇಕಾದ ಬಾಕಿ: ನೀವು ಪೂರೈಕೆದಾರರಿಗೆ ಕೊಡಬೇಕಾದದ್ದು | செலுத்த வேண்டியவை: சப்ளையர்களுக்கு நீங்கள் தர வேண்டியது | നൽകാനുള്ളത്: വിതരണക്കാർക്ക് നിങ്ങൾ നൽകാനുള്ളത് | देनदारी: सप्लायरों को आपको देना है |  |
| `mobile.purchasing.lot` | Lot {lot} | లాట్ {lot} | ಲಾಟ್ {lot} | லாட் {lot} | ലോട്ട് {lot} | लॉट {lot} |  |
| `mobile.reports.inventory.expires` | Expires | గడువు | ಅವಧಿ ಮುಕ್ತಾಯ | காலாவதி | കാലാവധി | एक्सपायरी |  |
| `mobile.reports.inventory.adjustments` | Adjustments (value) | సర్దుబాట్లు (విలువ) | ಹೊಂದಾಣಿಕೆಗಳು (ಮೌಲ್ಯ) | சரிசெய்தல்கள் (மதிப்பு) | അഡ്ജസ്റ്റ്മെന്റുകൾ (മൂല്യം) | एडजस्टमेंट (वैल्यू) | ml അഡ്ജസ്റ്റ്മെന്റുകൾ, because ക്രമീകരണങ്ങൾ means Settings. |

Reviewer flags from the agents: `mobile.purchasing.noProducts` ("Products Supplied" has no web translation yet); `mobile.dashboard.awaitingApproval` is long in ta and te; `mobile.tabs.kitchen` in ta with 6 tabs at 375 px; the wording of `mobile.dashboard.overdueOrders` in hi; kn tile labels "Expiring soon" and "Awaiting customer" may cut off; the ta Alerts tab uses the singular (அறிவிப்பு) to stay short.

The payment link text sent to customers is not in the catalogs: it stays English, like the emails (Sharath, 2026-12-02).

## Cut off on screen (for the reviewer)

The browser check on 2026-12-02 (`check-l1.mjs`) found these drafts too long for their space. Sharath chose to leave them for the native reviewer, who should pick shorter wording:

| Key | ta | ml | Where |
|---|---|---|---|
| `shell.nav.kitchenDashboard` | சமையலறை டாஷ்போர்டு | — | Sidebar at 1280 px, shown as "சமையலறை டாஷ்…" |
| `shell.nav.groups.reports` | அறிக்கைகள் & செயல்பாடு | റിപ്പോർട്ടുകളും പ്രവർത്തനങ്ങളും | Sidebar at 1280 px, cut with "…" |
| `shell.location.all` | அனைத்து இடங்களும் | എല്ലാ ലൊക്കേഷനുകളും | Header location switcher, cut at 1280 and 375 px |
| `shell.notifications.markAllRead` | அனைத்தையும் படித்ததாகக் குறி | എല്ലാം വായിച്ചതായി അടയാളപ്പെടുത്തുക | Bell popover header: wraps to 2 lines and crowds the title, at 1280 and 375 px (L2 area 5 check, 2026-12-14) |

Telugu, Kannada and Hindi fit everywhere checked.

### App bottom tabs at 375 px (L3, for the reviewer)

Sharath chose on 2026-12-02 to leave these for the native reviewer, who should pick shorter wording: ml (most tabs), kn (Orders, Alerts), ta (Kitchen).

### Numbers, app and web (Sharath, 2026-12-02)

Latin digits only, in every language. Lakh grouping in every language, kn and ml included: `₹1,25,000` (app `format.ts`, web `NUMBER_LOCALE`), not CLDR's `₹125,000`.

## Dashboard terms (languages plan L2, area 1, 2026-12-02)

Drafts by Claude for `dashboard.*`, `common.dateRange.*` and `common.density.*`; native review needed like every row above. Terms that differ per language and should stay the same across later areas:

| Term | te | kn | ta | ml | hi |
|---|---|---|---|---|---|
| Quotation | కొటేషన్ | ಕೊಟೇಶನ್ | விலைப்புள்ளி | ക്വട്ടേഷൻ | कोटेशन |
| Guests | అతిథులు | ಅತಿಥಿಗಳು | விருந்தினர்கள் | അതിഥികൾ | मेहमान |
| Event | ఈవెంట్ | ಈವೆಂಟ್ | நிகழ்வு | ഇവന്റ് | इवेंट |
| Revenue | ఆదాయం | ಆದಾಯ | வருவாய் | വരുമാനം | राजस्व |
| Inventory | ఇన్వెంటరీ | ದಾಸ್ತಾನು | இருப்பு | ഇൻവെന്ററി | इन्वेंटरी |
| Needs attention | శ్రద్ధ అవసరం | ಗಮನ ಬೇಕು | கவனம் தேவை | ശ്രദ്ധ വേണ്ടവ | ध्यान देने योग्य |
| Overdue (payment) | గడువు దాటింది | ಬಾಕಿ ಮೀರಿದೆ | தாமதம் | കാലാവധി കഴിഞ്ഞു | अतिदेय |

Reviewer flags: the greetings (`dashboard.header.good*`; hi afternoon uses नमस्कार); the calendar month shows the short month name outside English so it fits; weekday letters in the calendar card are first letters (te ఆ సో మం బు గు శు శ), the date picker uses short names; `dashboard.needsAttention.overdueDetail` ("and N more") in all five.

### Dashboard text that is long for its space (for the reviewer)

Shortened already so nothing cuts at 1280 px: kpi `awaitingResponse` (te, ta, ml), kpi `notDateFiltered` (ta), `publicMenu.set` (ta, ml), `eventInsights.title` (ta, ml). Still tight in the Orders Calendar card header at 1280 px: the month and year after the long title in ta ("ஆர்டர் காலெண்டர்" + "டிசு. 2026"). At 375 px the whole dashboard scrolls sideways in English too (#157), so 375 px widths are not judged here.

Not translated yet (other areas): the public-link field text inside the custom-link dialog (`SlugField`, settings area), the preview phone in that dialog (storefront, L2b), and the WhatsApp text the kitchen shares with customers (stays English, like emails).

## Order terms (languages plan L2, area 2, 2026-12-03)

Drafts by Claude for `orders.*`, `statusHistory.*`, `orderKind`, `venueType`, `vehicleAccess`, `common.catalog`, `common.customerPicker` and `common.sections`; native review needed like every row above. The rows above win: Order, Customer, Quotation, Event, Guests, Inventory, Delivery, Advance, Profit and the status words are reused as they are.

| Term | te | kn | ta | ml | hi |
|---|---|---|---|---|---|
| Single Order | సింగిల్ ఆర్డర్ | ಸಿಂಗಲ್ ಆರ್ಡರ್ | ஒற்றை ஆர்டர் | സിംഗിൾ ഓർഡർ | सिंगल ऑर्डर |
| Multi Order | మల్టీ ఆర్డర్ | ಮಲ್ಟಿ ಆರ್ಡರ್ | பல ஆர்டர் | മൾട്ടി ഓർഡർ | मल्टी ऑर्डर |
| Venue | వేదిక | ಸ್ಥಳ | இடம் | വേദി | वेन्यू |
| Vehicle access | వాహన ప్రవేశం | ವಾಹನ ಪ್ರವೇಶ | வாகன அணுகல் | വാഹന പ്രവേശനം | गाड़ी की पहुँच |
| Per plate | ఒక్కో ప్లేట్‌కు | ಪ್ರತಿ ಪ್ಲೇಟ್‌ಗೆ | ஒரு தட்டுக்கு | ഒരു പ്ലേറ്റിന് | प्रति प्लेट |
| Transportation cost | రవాణా ఖర్చు | ಸಾಗಣೆ ವೆಚ್ಚ | போக்குவரத்துச் செலவு | ഗതാഗത ചെലവ് | ट्रांसपोर्ट खर्च |
| Service cost | సర్వీస్ ఖర్చు | ಸೇವಾ ವೆಚ್ಚ | சேவைச் செலவு | സർവീസ് ചെലവ് | सर्विस खर्च |
| Discount | డిస్కౌంట్ | ರಿಯಾಯಿತಿ | தள்ளுபடி | ഡിസ്കൗണ്ട് | छूट |
| Expense | ఖర్చు | ವೆಚ್ಚ | செலவு | ചെലവ് | खर्च |
| Loss | నష్టం | ನಷ್ಟ | நஷ்டம் | നഷ്ടം | घाटा |
| Status history | స్టేటస్ చరిత్ర | ಸ್ಥಿತಿ ಇತಿಹಾಸ | நிலை வரலாறு | സ്റ്റാറ്റസ് ചരിത്രം | स्टेटस इतिहास |
| Manual (status change) | మాన్యువల్ | ಕೈಯಾರೆ | கைமுறை | മാനുവൽ | मैनुअल |
| Automatic | ఆటోమేటిక్ | ಸ್ವಯಂಚಾಲಿತ | தானியங்கி | ഓട്ടോമാറ്റിക് | ऑटोमैटिक |
| Recall (the menu) | వెనక్కి తీసుకోండి | ಹಿಂಪಡೆಯಿರಿ | திரும்பப் பெறு | തിരിച്ചെടുക്കുക | वापस लें |
| Stock | స్టాక్ | ಸ್ಟಾಕ್ | இருப்பு | സ്റ്റോക്ക് | स्टॉक |
| Recipe | రెసిపీ | ರೆಸಿಪಿ | சமையல் குறிப்பு | പാചകക്കുറിപ്പ് | रेसिपी |

Reviewer flags: hi Revenue is राजस्व on the web (Dashboard) and आमदनी in the app; the order page follows the web. ta uses இருப்பு for both Stock and Inventory, like the Dashboard. Venue in hi is the loanword वेन्यू that event teams say (स्थान reads as "place" in general). `orders.form.kindDialog.singleLoss` keeps the English ICU structure (plural branches) with the words reordered per language; te, ta and ml join the two counts with a comma, kn and hi with "and"; hi verb agreement (हट जाएँगे for every case) needs a native check.

### Order text that is long for its space (for the reviewer)

Seen in the browser at 1280 and 375 px on 2026-12-04 (Task 8, all six languages). Fixed in code, not wording: kn and ml date ranges (now ordered by the browser, e.g. ml "2026 ഡിസം 20 – 21"), and ta/ml summary labels that ran into their values (the label now grows to its longest word). Still tight, for shorter wording:

| Key | ta | ml | Where |
|---|---|---|---|
| `orders.inventory.sendButton` | பொருட்களை இந்த ஆர்டருக்கு அனுப்பு | ഇനങ്ങൾ ഈ ഓർഡറിലേക്ക് അയയ്ക്കുക | Inventory tab button, text cut at the card edge at 375 px |
| `orders.form.sections.customer.title` | வாடிக்கையாளர் விவரங்கள் | — | Card title clipped under the Edit button at 375 px |
| `orders.expenses.title` | செலவுகள் & லாபம் | ചെലവുകളും ലാഭക്ഷമതയും | Expenses card: the description wraps one word per line beside the Add button at 375 px (English squeezes too, less) |
| `orders.list.filters.allEventTypes` | — | — | List filter selects truncated at 375 px in ta |

Also at 375 px in ta and ml: order status badges cut at the card edge, and wrapped field labels (e.g. the children-count labels) sit tight line to line. The tab row scrolls sideways in every language; at 375 px the orders pages scroll sideways in English too (#157). The Telugu, Kannada and Hindi sheets (read 2026-12-03) flagged nothing else apart from the kn date ranges, now fixed.

## Kitchen Dashboard terms (languages plan L2, area 3, 2026-12-04)

Drafts by Claude for `kitchenDashboard.*` and `stageControl.*`; native review needed like every row above. The rows above win: Kitchen, the kitchen stage words, Order, Customer, Guests, Stock, Recipe, Purchase order and Kitchen Dashboard (`shell.nav.kitchenDashboard`) are reused as they are, and the app's kitchen screen (`mobile.kitchen.*`) gave the notes, "no dishes" and "Mark as" wording.

| Term | te | kn | ta | ml | hi |
|---|---|---|---|---|---|
| Production Planning | ప్రొడక్షన్ ప్లానింగ్ | ಉತ್ಪಾದನಾ ಯೋಜನೆ | உற்பத்தித் திட்டம் | പ്രൊഡക്ഷൻ പ്ലാനിംഗ് | प्रोडक्शन प्लानिंग |
| Preparation sheet | తయారీ షీట్ | ತಯಾರಿ ಹಾಳೆ | தயாரிப்புத் தாள் | തയ്യാറാക്കൽ ഷീറ്റ് | तैयारी शीट |
| Stage (kitchen) | దశ | ಹಂತ | நிலை | ഘട്ടം | स्टेज |
| Portion / cook for N | N మందికి వండండి | N ಜನರಿಗೆ ಅಡುಗೆ | N பேருக்குச் சமைக்க | N പേർക്ക് പാചകം | N लोगों के लिए पकाएँ |
| Cook quantity | వండే పరిమాణం | ಅಡುಗೆ ಪ್ರಮಾಣ | சமைக்கும் அளவு | പാചക അളവ് | पकाने की मात्रा |
| Shortfall | కొరత | ಕೊರತೆ | பற்றாக்குறை | കുറവ് | कमी |
| Ingredient | పదార్థం | ಪದಾರ್ಥ | மூலப்பொருள் | ചേരുവ | सामग्री |
| Draft recipe | డ్రాఫ్ట్ రెసిపీ | ಡ್ರಾಫ್ಟ್ ರೆಸಿಪಿ | வரைவு செய்முறை | ഡ്രാഫ്റ്റ് പാചകക്കുറിപ്പ് | ड्राफ़्ट रेसिपी |
| Stock taken | స్టాక్ తీసుకున్నారు | ಸ್ಟಾಕ್ ತೆಗೆದುಕೊಳ್ಳಲಾಗಿದೆ | இருப்பு எடுக்கப்பட்டது | സ്റ്റോക്ക് എടുത്തു | स्टॉक लिया गया |
| Meal (tab) | భోజనం | ಊಟ | உணவு | ഭക്ഷണം | भोजन |

Reviewer flags: the window phrase (`kitchenDashboard.window.*`) sits in brackets inside the board and production sentences ("… ({window}) …") so it reads in every grammar; English keeps "from {window}" word for word. English says "1 guests" (`{count} guests`, as the page always has), and the drafts keep a plain number to match (the catalog check refuses a plural where English has none). hi "आइटम" has the same singular and plural. ta uses நிலை for the kitchen Stage and for Status (same as the app). The prep sheet's category names "Add-ons" and "Uncategorised" and the "(Extra)" dish suffix come from the server and stay English (menu-approvals module).

### Kitchen Dashboard text that is long for its space (for the reviewer)

Seen in the browser at 1280 and 375 px on 2026-12-04 (Task 6, all six languages). Fixed in code, not wording: the board's list view now scrolls sideways inside its box instead of hiding the Stage column (ta and ml at 1280, English at 375). Still tight, for shorter wording:

| Key | Languages | Where |
|---|---|---|
| `kitchenDashboard.menu.none`, the card date | te kn ta ml | Board Grid view at 1280 (4 columns): the right half of each card clips "No menu assigned" and the date |
| `kitchenStage.*` in the card's stage select | te kn ta ml | Board Grid view at 1280: the stage select is cut at the card edge |
| `kitchenDashboard.prep.items` | ta ml | Prep sheet meal tabs: the item-count badge runs past the tab |
| `kitchenDashboard.prep.cookQty` | ta ml | Prep sheet column header wraps to three lines, cut at 375 px |
| `kitchenDashboard.production.createPo`, the shortfall table | ta | Production Planning at 375 px: button and last column run past the card (English scrolls sideways there too) |

Also seen, other areas: the order page's inventory table (orders area) cuts its last column in ta at 1280; the prep sheet's dish names are unreadable at 375 px in every language including English (issue #163, layout, not wording).

## Server-built labels (languages Part 2, 2026-12-11)

The mobile API sends codes next to the English labels it builds; the app shows these catalogs (`expenseCategory`, `receivableBucket`, `payableBucket`, `visitSource`, `visitDevice`, `orderChannel`). English is the server's text word for word (`src/modules/reports/__tests__/label-catalogs.test.ts`). The web Reports and Finance pages reuse them in L2 area 9. Every row is a draft by Claude and needs native review.

| Term | te | kn | ta | ml | hi |
|---|---|---|---|---|---|
| Labour (expense) | కూలీ | ಕೂಲಿ | கூலி | കൂലി | मज़दूरी |
| Rent | అద్దె | ಬಾಡಿಗೆ | வாடகை | വാടക | किराया |
| Salaries | జీతాలు | ಸಂಬಳ | சம்பளம் | ശമ്പളം | वेतन |
| Utilities | యుటిలిటీ బిల్లులు | ಯುಟಿಲಿಟಿ ಬಿಲ್‌ಗಳು | பயன்பாட்டுக் கட்டணங்கள் | യൂട്ടിലിറ്റി ബില്ലുകൾ | बिजली-पानी |
| Maintenance | మరమ్మతులు | ನಿರ್ವಹಣೆ | பராமரிப்பு | അറ്റകുറ്റപ്പണി | रखरखाव |
| Licences & fees | లైసెన్సులు & ఫీజులు | ಪರವಾನಗಿ & ಶುಲ್ಕ | உரிமங்கள் & கட்டணங்கள் | ലൈസൻസുകളും ഫീസുകളും | लाइसेंस और फ़ीस |
| Not yet due | ఇంకా గడువు రాలేదు | ಇನ್ನೂ ಗಡುವು ಬಂದಿಲ್ಲ | இன்னும் கெடு வரவில்லை | ഇനിയും കാലാവധി ആയിട്ടില്ല | अभी देय नहीं |
| N days late | N రోజులు ఆలస్యం | N ದಿನ ತಡ | N நாட்கள் தாமதம் | N ദിവസം വൈകി | N दिन देर |
| Phone / Tablet / Computer (device) | ఫోన్ / టాబ్లెట్ / కంప్యూటర్ | ಫೋನ್ / ಟ್ಯಾಬ್ಲೆಟ್ / ಕಂಪ್ಯೂಟರ್ | போன் / டேப்லெட் / கணினி | ഫോൺ / ടാബ്‌ലെറ്റ് / കമ്പ്യൂട്ടർ | फ़ोन / टैबलेट / कंप्यूटर |
| Website | వెబ్‌సైట్ | ವೆಬ್‌ಸೈಟ್ | இணையதளம் | വെബ്സൈറ്റ് | वेबसाइट |
| Storefront | స్టోర్‌ఫ్రంట్ | ಸ್ಟೋರ್‌ಫ್ರಂಟ್ | இணையக் கடை | സ്റ്റോർഫ്രണ്ട് | स्टोरफ़्रंट |

Google, WhatsApp, Instagram, Facebook and QR stay in Latin script. Reviewer flags: hi "बिजली-पानी" for Utilities is narrower than the English (gas and internet too); ta "கெடு" (deadline) for "due"; the ta, ml source names are long in the Storefront rows at 375 px.

## Menu approval terms (languages plan L2, area 4, 2026-12-12)

Drafts by Claude for `menuApprovals.*`, `menuApprovalReview.*` and the shared meal planner `menuPlanner.*` (also the quotation form's planner); native review needed like every row above. The rows above win: Menu approval (`orders.form.tabs.approval`), Venue, Per plate, Recall (the menu), Grand total (`orders.form.summary.grandTotal`), Quotation, Guests, the menu status words and the meal names are reused as they are.

| Term | te | kn | ta | ml | hi |
|---|---|---|---|---|---|
| Version (of the menu) | వెర్షన్ | ಆವೃತ್ತಿ | பதிப்பு | പതിപ്പ് | वर्ज़न |
| Customer link | కస్టమర్ లింక్ | ಗ್ರಾಹಕರ ಲಿಂಕ್ | வாடிக்கையாளர் இணைப்பு | ഉപഭോക്താവിനുള്ള ലിങ്ക് | ग्राहक का लिंक |
| Venue & delivery details | వేదిక & డెలివరీ వివరాలు | ಸ್ಥಳ & ಡೆಲಿವರಿ ವಿವರಗಳು | இடம் & டெலிவரி விவரங்கள் | വേദി & ഡെലിവറി വിവരങ്ങൾ | वेन्यू और डिलीवरी की जानकारी |
| Team notes | బృందం నోట్స్ | ತಂಡದ ಟಿಪ್ಪಣಿಗಳು | குழுக் குறிப்புகள் | ടീം കുറിപ്പുകൾ | टीम नोट्स |
| Price per plate | ఒక్కో ప్లేట్ ధర | ಪ್ರತಿ ಪ್ಲೇಟ್ ಬೆಲೆ | ஒரு தட்டுக்கான விலை | ഒരു പ്ലേറ്റിനുള്ള വില | प्रति प्लेट कीमत |
| Quote (the price) | ధర చెప్పండి | ಬೆಲೆ ತಿಳಿಸಿ | விலையைச் சொல் | വില പറയുക | कीमत बताएँ |
| Compare | పోల్చండి | ಹೋಲಿಸಿ | ஒப்பிடு | താരതമ്യം ചെയ്യുക | तुलना करें |
| Dish / food item | వంటకం | ಖಾದ್ಯ | உணவு | വിഭവം | व्यंजन |
| Meal (one meal of a day) | భోజనం | ಊಟ | உணவுவேளை | ഭക്ഷണം | खाना |
| Extra (dish beyond the cap) | ఎక్స్‌ట్రా | ಎಕ್ಸ್‌ಟ್ರಾ | கூடுதல் | എക്സ്ട്രാ | एक्स्ट्रा |
| Add-on | యాడ్-ఆన్ | ಆಡ್-ಆನ್ | ஆட்-ஆன் | ആഡ്-ഓൺ | ऐड-ऑन |
| Vegetarian / Non-Vegetarian | శాకాహారం / మాంసాహారం | ಸಸ್ಯಾಹಾರಿ / ಮಾಂಸಾಹಾರಿ | சைவம் / அசைவம் | വെജിറ്റേറിയൻ / നോൺ-വെജിറ്റേറിയൻ | शाकाहारी / मांसाहारी |
| Menu Preference | మెనూ ప్రాధాన్యం | ಮೆನು ಆದ್ಯತೆ | மெனு விருப்பம் | മെനു മുൻഗണന | मेन्यू पसंद |

Reviewer flags: the two "Cannot move a MenuSelection from {from} to {to}" errors (`menuApprovalReview.errors.cannotMove`, `.alreadyThere`) are reached only on a race; the server passes `from`/`to` as status codes (e.g. DRAFT) and `status` as the English label, so the drafts show those as they come (the catalog check needs the same arguments). ta "கூடுதல்" and hi "व्यंजन", "एक्स्ट्रा", "ऐड-ऑन" have the same singular and plural. hi shows the full words शाकाहारी / मांसाहारी on the drawer's Veg / Non-Veg badges (te, kn, ml use the short loanwords); ta uses சைவம் / அசைவம் for both. English "1 guests" stays as it is (`{guests} guests`, no plural), so the drafts keep a plain number.

### Menu approval text that is long for its space (for the reviewer)

Seen in the browser at 1280 and 375 px on 2026-12-12 and 2026-12-13 (Task 8, all six languages, headless). Fixed in code, not wording (2026-12-13): the stage buttons on the approval tab and the menu status badge (tab, status card, version list) now wrap inside their card instead of running past it. Still tight, for shorter wording:

| Key | Languages | Where |
|---|---|---|
| `menuApprovalReview.actions.sendUpdated`, `.approve` | ml ta | Approval tab at 375 px: the buttons now wrap onto two lines (they ran past the card before the fix); kn just fits on one line |
| `menuApprovalStatus.SENT_TO_CUSTOMER` | ml | The status badge wraps onto two lines at 375 px |
| `menuPlanner.drawer.save` | hi | "व्यंजन सेव करें" runs past the right edge at 375 px |
| `mealType.*` in the planner's meal buttons | ml ta kn | The approval tab at 1280 px: the names run into each other (issue #177, layout: English "Breakfast" spills too) |

## Notification terms (languages plan L2, area 5, 2026-12-13)

Drafts by Claude for `notifications.*` (the bell and the app's Alerts tab); native review needed like every row above. The rows above win: Order, Customer, Kitchen, Event, Quotation, Venue, Stock, Inventory, the menu status words, Delivered (`Kitchen: Delivered`) and Overdue (`Overdue (payment)`) are reused as they are. Trial, Plan, Renew and Paused take the words the plan banner and the plan-ended page already use (`shell.plan.*`, `pages.planEnded.*`); Notification takes the bell's title (`shell.notifications.title`).

| Term | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|
| Notification | నోటిఫికేషన్ | ಅಧಿಸೂಚನೆ | அறிவிப்பு | അറിയിപ്പ് | नोटिफ़िकेशन | The app's tab says Alerts (`mobile.tabs.notifications`). Draft, needs native review. |
| Trial (free trial) | ట్రయల్ (ఉచిత ట్రయల్) | ಟ್ರಯಲ್ (ಉಚಿತ ಟ್ರಯಲ್) | சோதனைக் காலம் (இலவச சோதனைக் காலம்) | ട്രയൽ (സൗജന്യ ട്രയൽ) | ट्रायल (फ़्री ट्रायल) | Draft, needs native review. |
| Plan (subscription) | ప్లాన్ | ಪ್ಲಾನ್ | திட்டம் | പ്ലാൻ | प्लान | Plan names stay as typed. Draft, needs native review. |
| Renew | రెన్యూ చేయండి | ನವೀಕರಿಸಿ | புதுப்பி | പുതുക്കുക | रिन्यू करें | Draft, needs native review. |
| Paused (account) | నిలిపివేయబడింది | ತಡೆಹಿಡಿಯಲಾಗಿದೆ | இடைநிறுத்தப்பட்டது | താൽക്കാലികമായി നിർത്തി | रोक दिया गया | te, ta and ml use the same word for Suspended (as `businessSuspended.*` does); kn and hi say Suspended with ಅಮಾನತು / निलंबित. Draft, needs native review. |
| Lead | లీడ్ | ಲೀಡ್ | லீட் | ലീഡ് | लीड | Loanword, as `dashboard.newOrder.lead`. Draft, needs native review. |
| Incomplete booking | అసంపూర్ణ బుకింగ్ | ಅಪೂರ್ಣ ಬುಕಿಂಗ್ | முழுமையடையாத முன்பதிவு | പൂർത്തിയാകാത്ത ബുക്കിംഗ് | अधूरी बुकिंग | ta முன்பதிவு (booking); the others the loanword. Draft, needs native review. |
| Dispatched (food has left) | బయలుదేరింది | ಹೊರಟಿದೆ | புறப்பட்டது | പുറപ്പെട്ടു | रवाना हो गया | "Food is on the way" / "has left". Draft, needs native review. |
| Delivered | డెలివరీ అయింది | ತಲುಪಿಸಲಾಗಿದೆ | வழங்கப்பட்டது | എത്തിച്ചു | डिलीवर हुआ | Same as `Kitchen: Delivered` above. |
| Overdue | గడువు దాటింది | ಬಾಕಿ ಮೀರಿದೆ | தாமதம் | കാലാവധി കഴിഞ്ഞു | अतिदेय | Same as `Overdue (payment)` above, also for an overdue task. Draft, needs native review. |
| Task | పని | ಕೆಲಸ | பணி | ജോലി | काम | As `orders.detail.staffingNeedsEventType`. Draft, needs native review. |
| Duty (staff on an event) | డ్యూటీ | ಕರ್ತವ್ಯ | பொறுப்பு | ചുമതല | ड्यूटी | Only in "You are on an event" (`… Duty: {duty}`). Draft, needs native review. |

Reviewer flags: the alert's duty names are `notifications.duty.*`, not `staffDuty.*`: English says "Kitchen" there, not "Cooking", so the drafts say Kitchen too; the other five duty words match `staffDuty.*`. "You are on an event" ends with "Duty: {duty}" in every language, so the duty word never has to take a case ending. Typed data (customer, event, task, driver and plan names, order numbers, the address) and amounts arrive as typed; the drafts add the case ending after them with a hyphen in ml (`{customerName}-നുള്ള`) and joined in te (`{eventDate}న`), as the existing drafts do. English "1 days" at the grace-period edge (`planEnded`) reads "1 day" in the drafts' plural. ml and hi have the same word for one and many days, so both branches match.

## Customer terms (languages plan L2, area 6, 2026-12-15)

Drafts by Claude for `customers.*`, `leadSource.*`, `quotationStatus.*` and `storefrontStep.*`; native review needed like every row above. The rows above win: Customer, Lead, Order, Quotation, Event, Guests, Website and Team notes are reused as they are; Abandoned Orders takes the sidebar's word (`shell.nav.abandonedOrders`), Activity the tab's (`shell.nav.tabs.activity`), Veg / Non-Veg the planner's (`menuPlanner.drawer.*`).

| Term | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|
| Enquiry | ఎంక్వైరీ | ವಿಚಾರಣೆ | விசாரணை | അന്വേഷണം | पूछताछ | "Is this an enquiry?" on the customer form. Draft, needs native review. |
| Lead source | లీడ్ మూలం | ಲೀಡ್ ಮೂಲ | லீட் மூலம் | ലീഡ് ഉറവിടം | लीड का स्रोत | Draft, needs native review. |
| Public menu link | పబ్లిక్ మెనూ లింక్ | ಸಾರ್ವಜನಿಕ ಮೆನು ಲಿಂಕ್ | பொது மெனு இணைப்பு | പബ്ലിക് മെനു ലിങ്ക് | पब्लिक मेन्यू लिंक | `leadSource.STOREFRONT` and the abandoned-order texts. Draft, needs native review. |
| Abandoned order | వదిలేసిన ఆర్డర్ | ಕೈಬಿಟ್ಟ ಆರ್ಡರ್ | கைவிடப்பட்ட ஆர்டர் | ഉപേക്ഷിച്ച ഓർഡർ | अधूरा ऑर्डर | As `shell.nav.abandonedOrders`. Draft, needs native review. |
| Active / Inactive (customer) | యాక్టివ్ / ఇన్‌యాక్టివ్ | ಸಕ್ರಿಯ / ನಿಷ್ಕ್ರಿಯ | செயலில் / செயலற்றது | സജീവം / നിഷ്ക്രിയം | सक्रिय / निष्क्रिय | Active as `shell.userMenu.active`. Draft, needs native review. |
| Note (customer note) | నోట్ | ಟಿಪ್ಪಣಿ | குறிப்பு | കുറിപ്പ് | नोट | Same word as the menu-approval notes. Draft, needs native review. |
| Quotation: Draft / Sent / Viewed / Accepted / Rejected / Expired | డ్రాఫ్ట్ / పంపబడింది / చూశారు / అంగీకరించారు / తిరస్కరించారు / గడువు ముగిసింది | ಡ್ರಾಫ್ಟ್ / ಕಳುಹಿಸಲಾಗಿದೆ / ನೋಡಿದ್ದಾರೆ / ಒಪ್ಪಿಕೊಂಡಿದ್ದಾರೆ / ತಿರಸ್ಕರಿಸಲಾಗಿದೆ / ಅವಧಿ ಮುಗಿದಿದೆ | வரைவு / அனுப்பப்பட்டது / பார்க்கப்பட்டது / ஏற்கப்பட்டது / நிராகரிக்கப்பட்டது / காலாவதியானது | ഡ്രാഫ്റ്റ് / അയച്ചു / കണ്ടു / സ്വീകരിച്ചു / നിരസിച്ചു / കാലാവധി കഴിഞ്ഞു | ड्राफ़्ट / भेजा गया / देखा गया / स्वीकार / अस्वीकृत / एक्सपायर | `quotationStatus.*`; Changes Requested as `menuApprovalStatus.CHANGES_REQUESTED`. The Quotations area reuses these. Draft, needs native review. |

Reviewer flags: "Customer Since {date}" puts the date first in kn, ta, ml and hi (`{date} से ग्राहक`), with the status word from an ICU `select`. Counts in the delete refusal use `plural` with the number shown as typed (`{n}`, so 1000 never becomes 1,000); hi says ऑर्डर/कोटेशन/इवेंट for one and many. The WhatsApp "Send Menu" message to the customer stays English (it goes to the customer).

### Customer text that is long for its space (for the reviewer)

| Where | Languages | What happens |
|---|---|---|
| `customers.profile.arrivedFrom` in the profile header at 375 px | all, English too | The arrival line is a row of three pieces (label, source, IP), so it wraps into a narrow column ("से / आए", English "Arrived / from"). Layout, not wording. |
| `customers.profile.since` | hi, kn, ta, ml | The date comes first ("05 नव॰ 2026 से ग्राहक"); check it reads naturally. |
| `customers.add.button` in the `/customers` header at 375 px | ta, ml | The long drafts (`வாடிக்கையாளரைச் சேர்`, `ഉപഭോക്താവിനെ ചേർക്കുക`) did not wrap (button `whitespace-nowrap`) and pushed the page sideways in every list view (Sharath saw the Tamil one 2026-12-15). Fixed at Sharath's pick by shorter drafts: ta `சேர்`, ml `ചേർക്കുക` ("Add"; the button has a + icon beside the Customers heading). Native reviewers: keep this button to one short word. |
| `customers.rows.searchQuotations`, `searchAbandoned` in the profile tabs | ta, ml | The full drafts needed up to 283 px in the search box (190 px after it was widened for other languages). Shortened at Sharath's word (2026-12-15) to the bare verb: ta `தேடு…`, ml `തിരயുക…` ("Search…"); the tab title above names the list. Native reviewers: keep these short. |

## Quotation terms (languages plan L2, area 7, 2026-12-15)

Drafts by Claude for `quotations.*` and `orders.form.fields.venueLocation`; native review needed like every row above. The rows above win: Quotation, Customer, Order, Event, Guests, Venue, Recall (the menu), Owner (`roles.owner`), Single / Multi Order, Menu Preference (`menuPlanner.preference.label`), Settings, Copy link, Send on WhatsApp, the quotation status words (`quotationStatus.*`), and "read-only" as the order page says it (`orders.form.frozen.*`). The form's shared words come from `orders.form.*` (Sharath's decision 1), so they were drafted in area 2.

| Term | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|
| Valid until | చెల్లుబాటు వరకు | ಮಾನ್ಯತೆ ತನಕ | செல்லுபடி வரை | സാധുത വരെ | मान्य तक | List column and form label; "Valid for" (the chip over "20 days") is the first word alone. Draft, needs native review. |
| Approval link | ఆమోద లింక్ | ಅನುಮೋದನೆ ಲಿಂಕ್ | ஒப்புதல் இணைப்பு | അംഗീകാര ലിങ്ക് | मंज़ूरी लिंक | "Customer approval link:" on a sent quotation. Draft, needs native review. |
| Convert to order | ఆర్డర్‌గా మార్చండి | ಆರ್ಡರ್ ಆಗಿ ಬದಲಿಸಿ | ஆர்டராக மாற்று | ഓർഡറാക്കി മാറ്റുക | ऑर्डर में बदलें | Draft, needs native review. |
| Terms | నిబంధనలు | ನಿಯಮಗಳು | நிபந்தனைகள் | നിബന്ധനകൾ | शर्तें | The quotation's terms field. Draft, needs native review. |
| Build menu (tab) | మెనూ తయారు చేయండి | ಮೆನು ರಚಿಸಿ | மெனு உருவாக்கு | മെനു തയ്യാറാക്കുക | मेन्यू बनाएँ | Draft, needs native review. |
| Pricing (tab) | ధర | ಬೆಲೆ | விலை | വില | कीमत | The same word as "pricing" in `orders.form.frozen.approved`. Draft, needs native review. |
| Menu Planning | మెనూ ప్లానింగ్ | ಮೆನು ಯೋಜನೆ | மெனு திட்டமிடல் | മെനു പ്ലാനിംഗ് | मेन्यू प्लानिंग | The planner inside the Build Menu tab, named in the form's notes. Draft, needs native review. |
| Venue Location | వేదిక ప్రదేశం | ಕಾರ್ಯಕ್ರಮದ ಸ್ಥಳ | நிகழ்வு இடம் | വേദിയുടെ സ്ഥലം | वेन्यू की जगह | `orders.form.fields.venueLocation`, also inside the server's "{field} is required.". Draft, needs native review. |
| Mark expired | గడువు ముగిసినట్లు గుర్తించండి | ಅವಧಿ ಮುಗಿದಿದೆ ಎಂದು ಗುರುತಿಸಿ | காலாவதி எனக் குறி | കാലാവധി കഴിഞ്ഞതായി മാർക്ക് ചെയ്യുക | एक्सपायर मार्क करें | Expired as `quotationStatus.EXPIRED`. Long in te, kn and ml for a header button: watch at 375 px. Draft, needs native review. |

Reviewer flags: the module's refusals (`quotations.errors.cannotSend`, `cannotRecall`, `cannotExpire`, `noLongerActionable`) get the status as its code (e.g. SENT), as the English always showed it; they are reached only on a race or a stale page. `quotations.notices.CHANGES_REQUESTED` keeps the English ICU `select` (with and without the customer's message, which stays as typed). `quotations.notices.build` words "the price comes from the Pricing tab" as "price, price tab" in te, ta, ml and hi; a native reviewer may find a smoother turn. The send notice after Send Quotation is checked by the unit test only (sending a complete quotation in a local browser run would notify the customer).

Cut-offs seen in the visible checks (2026-12-17, hi te kn ta ml at 375 px, ml also at 1280; read from screenshots; none overlaps or scrolls sideways): in the grid, the venue and long date ranges end in an ellipsis next to a wide status badge ("Lakeview H…", "16–17 జన, 20…"); on the Rejected card in ta the name shows "Priya N…" (English "Changes Requested" does the same); the detail page's tab row scrolls sideways, so a neighbouring tab is cut at the edge; the sort option "Total (high–low)" was clipped in ta and ml until the select popup was allowed to grow to its text (`catalog-browser.tsx`). Kannada dates come out as "ಜನ 7,2027" with no space after the comma (the locale's own date format). The date picker and phone field stay English everywhere (#183, accepted).

## Invoice and payment terms (languages plan L2, area 8, 2026-12-22)

Drafts by Claude for `invoices.*` and `payments.*`; native review needed like every row above. The rows above win: Order, Customer, Event, Guests, Menu, Venue, Overdue (`Overdue (payment)`), the payment words the app already uses (`mobile.payments.*`: Record payment, Payment link, Receipt, Balance due, Advance, Custom amount, Awaiting confirmation, Confirmed), `paymentType.*`, `paymentMethod.*`, `paymentStatus.*` (the paper's UNPAID / PARTIALLY PAID / PAID), Invoices (`shell.nav.invoices`), Finance (`shell.nav.groups.finance`), `common.cancel`. GST, CGST, SGST, IGST, HSN/SAC, GSTIN, UPI, UPI QR, Razorpay and PDF stay in Latin letters; "Powered by" next to the Platterly logo stays English (the brand line).

| Term | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|
| Invoice | ఇన్‌వాయిస్ | ಇನ್‌ವಾಯ್ಸ್ | விலைப்பட்டியல் | ഇൻവോയ്സ് | इनवॉइस | As `shell.nav.invoices` and the app's `mobile.documents.invoice`. Draft, needs native review. |
| Receipt | రసీదు | ರಸೀದಿ | ரசீது | രസീത് | रसीद | As the app's `mobile.payments.receipt`. Draft, needs native review. |
| Due date | గడువు తేదీ | ಪಾವತಿ ಗಡುವು | செலுத்த வேண்டிய தேதி | അവസാന തീയതി | देय तिथि | The list column "Due" is the first word alone (te గడువు, kn ಗಡುವು, ta கெடு, hi देय). Draft, needs native review. |
| Balance due | చెల్లించాల్సిన బ్యాలెన్స్ | ಬಾಕಿ ಮೊತ್ತ | செலுத்த வேண்டிய மீதி | അടയ്ക്കാനുള്ള ബാക്കി | बाकी राशि | As the app's `mobile.payments.balanceDue`. Draft, needs native review. |
| Payment link | చెల్లింపు లింక్ | ಪಾವತಿ ಲಿಂಕ್ | கட்டண இணைப்பு | പേയ്‌മെന്റ് ലിങ്ക് | पेमेंट लिंक | As the app's `mobile.payments.link`. Draft, needs native review. |
| Record payment | చెల్లింపు నమోదు చేయండి | ಪಾವತಿ ದಾಖಲಿಸಿ | கட்டணத்தைப் பதிவு செய் | പേയ്‌മെന്റ് രേഖപ്പെടുത്തുക | भुगतान दर्ज करें | As the app's `mobile.payments.record`. Long in te, ta and ml for the 3-button dialog footer: watch at 375 px. Draft, needs native review. |
| Overdue | గడువు దాటింది | ಬಾಕಿ ಮೀರಿದೆ | தாமதம் | കാലാവധി കഴിഞ്ഞു | अतिदेय | The glossary's `Overdue (payment)`, for the status badges, the tiles and the columns (as `orders.card.payment.overdue`). The Finance tab and the page's browser title take the tab's existing words (`shell.nav.tabs.overduePayments`: te బకాయి చెల్లింపులు, kn ಬಾಕಿ ಪಾವತಿಗಳು, ta நிலுவைக் கட்டணங்கள், ml കുടിശ്ശിക പേയ്‌മെന്റുകൾ, hi बकाया भुगतान), which the app also uses: so one page shows both words. A reviewer should pick one. The day count ("{n} days overdue") follows the app's wording in kn, ta and ml. Draft, needs native review. |
| Taxable value | పన్ను విధించదగిన విలువ | ತೆರಿಗೆಗೆ ಒಳಪಡುವ ಮೌಲ್ಯ | வரிக்குட்பட்ட மதிப்பு | നികുതി ബാധകമായ മൂല്യം | कर योग्य मूल्य | GST wording on the paper. Draft, needs native review. |

Reviewer flags: the paper's title and status words (`invoices.paper.title.*`, `statuses.*`) are upper case in English; the Indic scripts have no case, so they are the plain words. `payments.notice.withNote` ("{message} {note}") and `linkReady` ("{message} {amount}.") join two server sentences; hi ends `linkReady` with "।". `payments.errors.confirmOverBalance` was reworded as "would be paid more than the order owes" in every language. The server's refusals and notices are shown only on the web; the app's API answers stay English (decision 2). Likely tight at 375 px (to check in Task 8): the Record Payment footer ("Cancel / Record Only / Record & Send Receipt") and the payment-link footer in te, ta and ml; the Finance tiles' "Longest overdue" in te and ml; the paper's two-column header ("Invoice Information" / "Customer Information") in ta and ml. Seen in the hi 375 px check (2026-12-22): the paper's "Catering Services" line (`invoices.paper.cateringServices`) is drawn upper case with wide letter spacing, which pulls the Devanagari letters apart ("के ट रिं ग  से वा एँ"); the Finance sort box cuts "सबसे पुराने अतिदेय पहले" to "सबसे पुराने अतिदेय पह".

Seen in the browser at 1280 and 375 px on 2026-12-22 (Task 8, all six languages, visible). Shortened: hi `invoices.overdue.sort.oldest` is now "सबसे पुराने पहले". Fixed in code, not wording: outside English the paper's "Catering Services" line has no upper case or letter spacing, the paper's event cells and status badge wrap instead of being cut (ta "செலுத்தப்படவில்லை"), the Record Payment and payment-link footers wrap (ta), the invoice list's amount note and due date wrap (ta at 1280), and on Finance the list headers and the Record payment button wrap (ta, te, ml at 1280); in every language the sort box grows to its label and the paper's charges table stacks below 640 px. Two words for "overdue" stay for the reviewer: the Finance tab (बकाया-type) and the badges (अतिदेय-type).

## Staff terms (languages plan L2, Staff area, 2026-12-22)

Drafts by Claude for `staff.*`, `staffing.*`, `staffingStatus`, `dispatchStatus` and `setupStatus`; native review needed like every row above. The rows above win: Event, Guests, Order, Customer, Kitchen, Venue, Active / Inactive, Delivered (`Kitchen: Delivered`), the duty words (`staffDuty.*`, so Setup and Event Manager are those words) and the meal names. The app's staff screen (`mobile.staffing`) is the reference for the picker words (Staff, picked, Add person, free, booked, Also booked, Remove), so the web and the app say the same. Role names (Admin, Kitchen Team, …) and vehicle types (Tempo, Van, …) stay English in every language (Sharath, 2026-12-22).

| Term | te | kn | ta | ml | hi | Note |
|---|---|---|---|---|---|---|
| Staff | సిబ్బంది | ಸಿಬ್ಬಂದಿ | பணியாளர்கள் | ജീവനക്കാർ | स्टाफ़ | As the app's `mobile.staffing.title`. Draft, needs native review. |
| Staffing | సిబ్బంది ఏర్పాటు | ಸಿಬ್ಬಂದಿ ವ್ಯವಸ್ಥೆ | பணியாளர் ஒதுக்கீடு | സ്റ്റാഫിംഗ് | स्टाफ़िंग | Putting people on an event (card title, page title, the incomplete tile). ta ஒதுக்கீடு (allocation), so it does not clash with ஏற்பாடு (Setup); ml the loanword, because ക്രമീകരണം reads as Settings. Draft, needs native review. |
| Operational staff | ఆపరేషనల్ సిబ్బంది | ಕಾರ್ಯಾಚರಣೆ ಸಿಬ್ಬಂದಿ | செயல்பாட்டுப் பணியாளர்கள் | ഓപ്പറേഷണൽ ജീവനക്കാർ | ऑपरेशनल स्टाफ़ | Floor staff with no login. Draft, needs native review. |
| Usual duty | సాధారణ డ్యూటీ | ಸಾಮಾನ್ಯ ಕರ್ತವ್ಯ | வழக்கமான பணி | സാധാരണ ചുമതല | आम ड्यूटी | Duty as the notifications row (`… Duty: {duty}`), except ta பணி. Draft, needs native review. |
| Logistics | లాజిస్టిక్స్ | ಲಾಜಿಸ್ಟಿಕ್ಸ್ | போக்குவரத்து | ലോജിസ്റ്റിക്സ് | लॉजिस्टिक्स | Loanword, ta போக்குவரத்து (transport, as `Transportation cost`). Draft, needs native review. |
| Dispatch | డిస్పాచ్ | ರವಾನೆ | அனுப்புதல் | ഡിസ്പാച്ച് | डिस्पैच | "Dispatch status". Draft, needs native review. |
| Vehicle / Driver | వాహనం / డ్రైవర్ | ವಾಹನ / ಚಾಲಕ | வாகனம் / ஓட்டுநர் | വാഹനം / ഡ്രൈവർ | गाड़ी / ड्राइवर | hi गाड़ी as `Vehicle access`. Draft, needs native review. |
| Staffing: Not started / In progress / Complete | ప్రారంభించలేదు / జరుగుతోంది / పూర్తయింది | ಆರಂಭಿಸಿಲ್ಲ / ನಡೆಯುತ್ತಿದೆ / ಪೂರ್ಣಗೊಂಡಿದೆ | தொடங்கவில்லை / நடைபெறுகிறது / முடிந்தது | ആരംഭിച്ചിട്ടില്ല / നടക്കുന്നു / പൂർത്തിയായി | शुरू नहीं हुआ / जारी है / पूरा हुआ | `staffingStatus.*`; Setup uses the same first two, with Done as te పూర్తయింది, kn ಮುಗಿದಿದೆ, ta முடிந்தது, ml കഴിഞ്ഞു, hi हो गया (`setupStatus.*`). Draft, needs native review. |
| Dispatch: Not dispatched / Loading / On the way / Delivered | ఇంకా బయలుదేరలేదు / లోడ్ అవుతోంది / దారిలో ఉంది / డెలివరీ అయింది | ಇನ್ನೂ ಹೊರಟಿಲ್ಲ / ಲೋಡ್ ಆಗುತ್ತಿದೆ / ದಾರಿಯಲ್ಲಿದೆ / ತಲುಪಿಸಲಾಗಿದೆ | புறப்படவில்லை / ஏற்றப்படுகிறது / வழியில் உள்ளது / வழங்கப்பட்டது | പുറപ്പെട്ടില്ല / ലോഡ് ചെയ്യുന്നു / വഴിയിലാണ് / എത്തിച്ചു | रवाना नहीं हुआ / लोड हो रहा है / रास्ते में / डिलीवर हुआ | `dispatchStatus.*`. "Not dispatched" and the "Left {when}" stamp use the verb of the notifications row "Dispatched" (te బయలుదేరింది, hi रवाना); "On the way" is its own phrase, as in English. Draft, needs native review. |

Reviewer flags: hi says सदस्य for one and many members, and इवेंट for one and many events. The refused delete keeps English "event(s)" word for word; the drafts use a real plural. "Save {title}" puts the typed or built slot title (e.g. "Day 1 · Lunch") before the verb in every language. The dispatch stamps ("Left {when}.") take the date as the browser writes it; te adds కు, kn ಕ್ಕೆ, ml -ന് after it, ta and hi a separate word (அன்று, को).

Seen in the hi check at 375 px (2026-12-22), left for the reviewer (Sharath): the per-event logistics title (`orders.form.slotTitle` + the meal, "दिन 1 · दोपहर का खाना") wraps to 3 lines beside the copy and arrow buttons; in the "+ Add person" picker the person's name wraps to 2 lines beside the booking hint (`staffing.picks.booked`). Neither is cut.

Shortened after the visible check in te kn ta ml (2026-12-23, Sharath's pick, as the Customers area did): the Staff page's Add button (`staff.drawer.button`) is the bare verb (te జోడించండి, kn ಸೇರಿಸಿ, ta சேர், ml ചേർക്കുക; the + icon sits beside the Staff heading), because the full words made the page scroll sideways at 375 px in ta and ml and squeezed the subtitle in te and kn; the duty columns' "+ Add person" (`staffing.picks.addPlaceholder`) is "+" and the same verb (cut at 1280 px); ta and ml "Not dispatched" drop "yet" (the event tab's badge ran past its card); ml's Event Manager placeholder is "തിരഞ്ഞെടുക്കുക" (Select; the label above names the field). Native reviewers: keep these short. Fixed in code, not wording: the range box ("Next 3 days") grows to its label. Still for the reviewer: at 1280 px the duty headings (`staffDuty.SERVING` ta பரிமாறுதல், `staffDuty.SETUP` ml സജ്ജീകരണം) touch their narrow card's edge. te and kn write times with Latin AM/PM (the locale's own format).
