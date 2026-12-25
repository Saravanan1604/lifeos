// ============================================================
//  autocat.js — build 753: the app picks the category by itself.
//  One guesser for every way an entry comes in: the add screen,
//  quick add, voice, assistant, SMS, CSV, Excel, PDF, screenshots.
//
//  Order: what you taught it (a category you changed) → your own
//  category names → the shops and words in _AC_LIST → names seen in
//  your past entries. Not sure = null, so the entry goes to "Other".
//
//  To teach the app a new shop: add it to the right line below.
//  Each line: type, categories (the first one you have is used, so a
//  category you made, like "Bike" or "Gold", wins over the built-in
//  one), then shops and words. "~word" = weak: used only when nothing
//  better is found. "=word" = only when written exactly like this
//  (so the name Kiran is not read as a kirana shop).
// ============================================================
const _AC_LIST = [
  // ── Groceries & home needs ──
  ['expense', 'Groceries', `bigbasket, big basket, innovative retail concepts, blink commerce, kiranakart, avenue e commerce, bbnow, bb now, bbdaily, blinkit, grofers, zepto, instamart, swiggy instamart, dunzo, jiomart, jio mart,
    dmart, d mart, avenue supermarts, reliance fresh, reliance smart, reliance mart, smart bazaar, smart point, spencers, spencer retail, nilgiris, more supermarket,
    more megastore, more retail, heritage fresh, easyday, star bazaar, ratnadeep, lulu hypermarket, big bazaar, natures basket, metro cash carry, country delight, milkbasket,
    licious, freshtohome, fresh to home, tendercuts, pazhamudir, pazhamuthir, uzhavar sandhai, uzhavar santhai, uzhavan angadi, aavin, supermarket, super market, supermarkets,
    hypermarket, hyper market, super mart, minimart, mini mart, departmental store, departmental, provision, provision store, general store, =kirana, maligai, maligai kadai, grocery,
    groceries, grocer, ration, ration shop, vegetable, veggies, veg shop, kaikari, kaai kari, kaikani, sandhai, santhai, fruit, fruits, fruit shop, pazham, milk, milk packet, paal, curd, thayir, butter,
    ghee, paneer, cheese, egg, eggs, muttai, rice bag, rice, arisi, dal, paruppu, atta, flour, maavu, idli maavu, dosa batter, cooking oil, ennai, sugar, salt, masala, spices, coconut, onion,
    tomato, thakkali, vengayam, potato, carrot, keerai, spinach, bread, mutton shop, chicken shop, chicken stall, mutton stall, broiler, meat, meat shop, fish market, fish shop, kari kadai, soap, detergent,
    washing powder, dishwash, toothpaste, water can, can water, ~stores, ~mart, ~market, ~farms, ~farm,
    மளிகை, காய்கறி, காய்கறிகள், பால், அரிசி, முட்டை, பழம், பழங்கள், தயிர், எண்ணெய், பருப்பு, சர்க்கரை`],
  // ── Food & eating out ──
  ['expense', 'Eating Out|Outside Food|Restaurant|Dining|Food', `kfc, mcdonalds, =devyani, sapphire foods, hardcastle, jubilant foodworks, bundl, =sangeethas, mcdonald, mc donalds, mc donald, mcd, dominos, domino, pizza hut, pizza, burger king, burger, subway, starbucks, cafe coffee day, ccd, barista, tim hortons, chaayos,
    chai point, chai kings, third wave coffee, blue tokai, taco bell, popeyes, wendys, wow momo, momo, momos, la pinoz, papa johns, behrouz, faasos, eatsure, eatclub, box8, ovenstory, swiggy, zomato,
    magicpin, dineout, foodpanda, hungerbox, barbeque nation, barbecue, barbeque, bbq, haldiram, haldirams, bikanervala, adyar ananda bhavan, a2b, saravana bhavan, ananda bhavan, anandha bhavan, bhavan,
    bhawan, thalappakatti, thalapakatti, dindigul thalappakatti, anjappar, buhari hotel, junior kuppanna, sangeetha veg, sangeetha restaurant, murugan idli, ratna cafe, restaurant, restarant, resturant,
    restaurent, restaurants, resto, cuisine, hotel, hotels, hotal, mess, canteen, hospital canteen, office canteen, unavagam, unavakam, dhaba, eatery, food court, food street, food, foods, fast food, kitchen,
    biryani, biriyani, briyani, biriyaani, bryani, biriani, tiffin, tiffen, breakfast, lunch, dinner, brunch, meals, meal, full meals, saapadu, sapadu, sappadu, saappadu, chappadu, idli, idly, dosa, dosai, thosai, idiyappam, puttu, appam, uthappam, upma, kozhukattai, sundal, kothu parotta, delicacies, bhojanalaya, vending machine, parotta, parota,
    porotta, barotta, paratha, chapati, chapathi, chappathi, poori, vada, vadai, bajji, bonda, samosa, panipuri, pani puri, chaat, noodles, fried rice, chicken rice, egg rice, lemon rice, curd rice, shawarma,
    shawaya, grill chicken, tandoori, soup, sandwich, pasta, maggi, french fries, rolls, chicken, mutton, prawn, omelette, kothu, treat, food order, catering, caterers, ~pongal, ~kari, ~fish, ~water, ~bar,
    சாப்பாடு, உணவு, பிரியாணி, ஹோட்டல், மதிய உணவு, டிபன், பரோட்டா, தோசை, இட்லி`],
  ['expense', 'Tea|Tea & Snacks|Tea & Coffee|Snacks|Coffee|Eating Out|Outside Food|Food', `tea, tea stall, tea shop, tea kadai, chai, chaya, coffee, coffe, coffee shop, coffee bar, coffee day, kaapi, kapi, cafe, cafeteria, bakery, bakers, bakes, cake, cakes, cake house, cake shop, puff, puffs, egg puff,
    sweets, sweet, sweet shop, snack, snacks, biscuit, biscuits, cookies, chocolate, chocolates, chips, popcorn, murukku, mixture, juice, juice shop, fruit juice, cool drinks, cooldrinks, cool drink, soft drink,
    soda, coke, pepsi, 7up, sprite, lassi, milkshake, milk shake, rose milk, buttermilk, badam milk, ilaneer, elaneer, tender coconut, ice cream, icecream, ice creams, ibaco, arun icecream, arun ice cream, baskin robbins,
    kwality walls, naturals ice cream, natural ice cream, krispy kreme, dunkin, donut, donuts, halwa, jalebi, =karupatti, jigarthanda, smoothie, smoothies, kulfi, falooda, faluda, nannari, sarbath, backery, beeda, beda stall, paan,
    டீ, காபி, டீ கடை, பேக்கரி, ஜூஸ், ஸ்வீட்`],
  ['expense', 'Drinks|Alcohol|Liquor|Food', `tasmac, beer, wine, wines, liquor, whisky, whiskey, brandy, rum, vodka, cigarette, cigarettes, cigar, hookah, pub`],
  // ── Fuel, vehicle, transport ──
  ['expense', 'Petrol|Fuel', `petrol, petrol bunk, petrol pump, petrol bank, petroleum, diesel, fuel, fuels, bunk, hpcl, bpcl, iocl, indian oil, indianoil, bharat petroleum, hindustan petroleum, hp petrol, hp pump, hp petrol pump, nayara, shell,
    essar, jio bp, reliance bp, bp mobility, reliance petroleum, filling station, fuel station, service station, cng, ev charging, charging station, பெட்ரோல், டீசல்`],
  ['expense', 'Bike|Bike Service|Vehicle|Car|Transport', `bike service, bike repair, bike wash, water wash, car wash, car service, vehicle service, vehicle repair, scooter service, puncture, puncher, tyre, tyres, tire, mechanic, garage, spare parts, spares, engine oil, oil change,
    helmet, two wheeler, motors, motor, royal enfield, enfield, yamaha, honda, bajaj auto, tvs motor, tvs motors, hero motocorp, suzuki, maruti, hyundai, tata motors, toyota, apollo tyres, mrf, ceat, bike battery, number plate,
    driving licence, driving license, rto, parivahan, pollution certificate, ~bike, ~car, ~scooter, ~vehicle, வண்டி`],
  ['expense', 'Transport', `uber, ola, ani technologies, roppen, ola cabs, olacabs, rapido, namma yatri, redtaxi, red taxi, fasttrack taxi, meru cabs, blusmart, auto, auto fare, autorickshaw, auto rickshaw, share auto, taxi, cab, cabs, bus, bus ticket, bus fare, bus pass, bus stand,
    town bus, tnstc, setc, ksrtc, msrtc, redbus, abhibus, intrcity, zingbus, metro, metro card, metro rail, cmrl, parking, toll, toll plaza, tollgate, fastag, fast tag, fastag recharge, nhai, car rent, bike rent, bike taxi, porter, travel fare,
    பஸ், ஆட்டோ, பேருந்து`],
  ['expense', 'Train|Transport|Travel', `train, train ticket, train tickets, irctc, railway, railways, indian railways, uts, local train, tatkal, ரயில்`],
  ['expense', 'Trip|Travel', `flight, flights, flight ticket, air ticket, airlines, airline, airways, indigo, interglobe, air india, spicejet, akasa, vistara, airasia, emirates, makemytrip, make my trip, goibibo, cleartrip, yatra, ixigo, easemytrip, agoda, booking com, airbnb,
    oyo, treebo, fabhotels, hotel booking, hotel stay, hotel room, room booking, lodge, lodging, resort, homestay, home stay, cottage, trip, tour, tourism, tourist, tours, tours travels, holiday, holidays, vacation, visa fee, visa fees, passport, travels, travel, sightseeing, boating, trekking,
    பயணம், சுற்றுலா`],
  // ── Shopping ──
  ['expense', 'Clothes|Clothing|Dress|Dresses|Shopping', `max, max fashion, max retail, trends, reliance trends, lifestyle international, trent limited, trent, otto, zudio, westside, pantaloons, lifestyle, shoppers stop, hnm, zara, uniqlo, marks spencer, levis, raymond, peter england, louis philippe, allen solly, van heusen, us polo, u s polo, jockey, ramraj,
    indian terrain, john players, twills, fbb, brand factory, vmart, v mart, reliance centro, azorte, yousta, myntra, ajio, fashnear, bewakoof, souled store, snitch, saravana stores, super saravana, pothys, chennai silks, kumaran silks, kumaran stores, rmkv, nalli,
    textiles, textile, silks, garments, garment, readymade, readymades, boutique, fashion, fashions, clothing, clothes, cloths, cloth, dress, dresses, shirt, shirts, t shirt, t shirts, tshirt, tshirts, pant, pants, jeans, trouser, trousers, shorts,
    kurta, kurti, saree, sarees, sari, chudidar, chudithar, churidar, lungi, veshti, dhoti, innerwear, inners, hoodie, jacket, sweater, blouse, tailor, tailors, tailoring, stitching, thuni, thuni kadai, pudavai,
    துணி, சட்டை, புடவை, சேலை`],
  ['expense', 'Shoes|Footwear|Clothes|Clothing|Shopping', `bata, nike, adidas, puma, reebok, skechers, asics, crocs, woodland, relaxo, campus shoes, metro shoes, mochi shoes, khadims, sparx, trends footwear, shoe, shoes, shoe shop, footwear, foot wear, sandal, sandals, slipper, slippers, chappal, chappals, cheppal,
    seruppu, socks, செருப்பு`],
  ['expense', 'Electronics|Gadgets|Gadget|Shopping', `croma, reliance digital, vijay sales, poorvika, sangeetha mobiles, univercell, supreme mobiles, vasanth co, darling electronics, electronics, electronic, mobile shop, mobiles, mobile phone, new phone, new mobile, smartphone, iphone, samsung, oneplus,
    xiaomi, redmi, realme, vivo, oppo, laptop, computer, computers, dell, lenovo, printer, headphone, headphones, headset, earphone, earphones, earbuds, earpods, airpods, charger, power bank, powerbank, usb cable, data cable, charging cable, pendrive, pen drive,
    memory card, hard disk, keyboard, mouse, monitor, smart watch, smartwatch, television, tv, fridge, refrigerator, washing machine, mixer, mixie, grinder, iron box, speaker, camera, phone cover, phone case, tempered glass, screen guard`],
  ['expense', 'Gold|Jewellery|Jewelry|Jewels|Shopping', `tanishq, grt, grt jewellers, lalitha jewellery, =lalithaa, joyalukkas, kalyan jewellers, malabar gold, =thangamayil, =thangamaligai, bhima jewellers, caratlane, bluestone, jewellers, jeweller, jewellery, jewelry, jewelers, jewels, jewel, gold chain, gold ring, gold coin,
    bangle, bangles, earring, earrings, necklace, bracelet, nagai, kolusu, silver, ~gold, ~ring, ~chain, நகை, தங்கம்`],
  ['expense', 'Household|Home|Home Needs|Furniture|Shopping', `ikea, pepperfry, urban ladder, home centre, homecentre, home center, wakefit, sleepwell, furniture, mattress, pillow, bedsheet, bed sheet, curtain, curtains, utensils, pathirakadai, pathira kadai, chair, table, sofa, cot, cupboard, almirah, vessel, vessels, kitchen items, kitchen set, crockery, cookware, bucket, hardware, hardwares, paint, paints,
    asian paints, electricals, electrical shop, fan, bulb, tube light, plants, garden, broom, mop, flask, water bottle`],
  ['expense', 'Household|Home|Home Needs|Maintenance|Utilities', `electrician, plumber, plumbing, carpenter, ac service, ac repair, ro service, water purifier, pest control, maid, servant, cleaning, house cleaning, home repair, laundry, ironing, iron man, dry clean, dry cleaning, dhobi`],
  ['expense', 'Kids|Baby|Baby Care|Child|Children|Shopping', `diaper, diapers, pampers, huggies, baby, baby food, firstcry, first cry, toys, toy, toy shop, kids, kids wear`],
  ['expense', 'Pets|Pet|Shopping', `dog food, cat food, pet food, pet shop, pedigree, whiskas, veterinary, vet`],
  ['expense', 'Shopping', `amazon, amzn, flipkart, ekart, meesho, snapdeal, tata cliq, tatacliq, shopsy, nykaa, purplle, limeroad, decathlon, titan, fastrack, sonata, casio, shopping, mall, phoenix mall, express avenue, forum mall, marina mall, fancy store, bazaar, bazar, emporium, collections, watch, watches, bag, bags,
    handbag, backpack, wallet, belt, sunglasses, goggles, umbrella, luggage, trolley bag, ecommerce, e commerce, reliance retail, ~retail, ~reliance, ~shop, ~store, ஷாப்பிங்`],
  // ── Health & personal care ──
  ['expense', 'Medicine|Medicines|Medical|Health', `apollo pharmacy, medplus, med plus, netmeds, pharmeasy, 1mg, tata 1mg, truemeds, wellness forever, pharmacy, pharma, chemist, druggist, medical, medicals, medical shop, medical store, medical stores, medicine, medicines, tablet, tablets, capsule, capsules,
    injection, syringe, insulin, glucometer, test strips, syrup, ointment, bandage, first aid, marundhu, marunthu, marundhu kadai, maruthu kadai, மருந்து, மாத்திரை`],
  ['expense', 'Hospital|Doctor|Medical|Health', `apollo, apollo hospital, apollo hospitals, apollo clinic, max hospital, max healthcare, practo, hospital, hospitals, clinic, nursing home, doctor, doctors, doctor fee, doctor fees, dr fee, dr fees, consultation, checkup, check up, blood test, sugar test, bp check, lab, labs, laboratory,
    diagnostic, diagnostics, scan centre, scan center, mri scan, ct scan, x ray, xray, ecg, thyrocare, metropolis, lal pathlabs, dental, dentist, teeth, eye test, eye hospital, eye care, vision care, optical, opticals, optician, opticians, spectacles, specs, contact lens, lenskart, titan eye, titan eyeplus, physio,
    physiotherapy, ayurveda, ayurvedic, siddha, homeopathy, homeo, health, healthcare, health care, diabetes, diabetic, vaccine, vaccination, ambulance, surgery, மருத்துவமனை, டாக்டர்`],
  ['expense', 'Gym|Fitness|Health', `gym, gym fees, gym membership, fitness, cult fit, cultfit, curefit, anytime fitness, golds gym, yoga, zumba, workout, protein powder, whey, whey protein, creatine, muscleblaze, supplement, supplements, ஜிம்`],
  ['expense', 'Personal Care|Grooming|Beauty|Salon|Health', `salon, saloon, unisex salon, parlour, parlor, beauty parlour, beauty, barber, haircut, hair cut, hair spa, hair color, hair colour, hair oil, beard, beard trim, shaving, shave, trimmer, trimming, facial, spa, massage, manicure, pedicure, waxing, threading, makeup, cosmetics, cosmetic,
    skincare, skin care, face wash, facewash, sunscreen, moisturizer, moisturiser, lotion, shampoo, conditioner, perfume, deodorant, deo, lipstick, lakme, naturals, naturals salon, green trends, toni guy, jawed habib, urban company, urbanclap, mamaearth, derma, nivea, gillette, razor, sanitary, whisper pads,
    mudi vettu, mudivettu, சலூன், முடி வெட்டு`],
  // ── Bills, home running costs ──
  ['expense', 'Electricity|EB|EB Bill|Current Bill|Power|Utilities|Bills', `tneb, tangedco, tnpdcl, bescom, kseb, apspdcl, tsspdcl, msedcl, mahavitaran, tata power, adani electricity, torrent power, bses, electricity, electricity bill, electric bill, eb, eb bill, e b bill, current bill, power bill, light bill, மின்சாரம், மின் கட்டணம், கரண்ட் பில்`],
  ['expense', 'Gas|Water|Utilities|Bills', `gas cylinder, cylinder, lpg, indane, bharat gas, bharatgas, hp gas, gas booking, gas bill, piped gas, mahanagar gas, indraprastha gas, gas, water bill, water tax, metro water, cmwssb, drinking water, utility, utilities, கேஸ், சிலிண்டர், தண்ணீர்`],
  ['expense', 'Recharge|Mobile Recharge|Mobile|Phone|Internet|Bills|Utilities', `jio, reliance jio, jio recharge, jiofiber, jio fiber, jio prepaid, airtel, vodafone, vodafone idea, vi recharge, vi postpaid, vi prepaid, bsnl, recharge, recharged, mobile recharge, mobile recharged, phone recharge, postpaid, prepaid, mobile bill, phone bill, top up, topup, data pack, broadband, internet,
    wifi, wi fi, fibernet, act fibernet, hathway, tata play, tata sky, sun direct, sundirect, dish tv, dishtv, d2h, dth, cable tv, cable bill, tv recharge, air fiber, airfiber, excitel, railwire, sim card, ~cable, ~mobile, ~phone, ரீசார்ஜ்`],
  ['expense', 'Tax|Taxes|Bills', `property tax, house tax, income tax, professional tax, road tax, tax, gst, challan, fine, penalty, bill payment, bill, bills, billdesk, bank charges, bank charge, atm charges, sms charges, annual fee, late fee, credit card bill, card bill, card payment, service charge, பில், வரி`],
  ['expense', 'Rent|House Rent', `rent, house rent, room rent, home rent, shop rent, pg, pg rent, paying guest, hostel, hostel fee, hostel fees, lease, landlord, house owner, nobroker, flat maintenance, apartment maintenance, society maintenance, house advance, room advance, vaadagai, vadagai, vaadakai, ~maintenance, வாடகை`],
  ['expense', 'Loan / EMI|Loan|Loans|EMI', `emi, e m i, loan, loan emi, home loan, housing loan, car loan, bike loan, personal loan, gold loan, jewel loan, nagai kadan, education loan, loan repayment, loan interest, bajaj finance, bajaj finserv, bajajfin, hdb financial, hdbfs, home credit, muthoot, manappuram, shriram finance, cholamandalam,
    tvs credit, tata capital, mahindra finance, kreditbee, moneyview, lazypay, credit card emi, interest, vatti, kadan, கடன், வட்டி`],
  ['expense', 'Insurance', `lic, l i c, lic premium, lic of india, life insurance, insurance, insurence, policy premium, insurance premium, hdfc life, hdfc ergo, sbi life, max life, icici prudential, icici lombard, tata aia, tata aig, bajaj allianz, star health, niva bupa, max bupa, care health, acko, digit insurance, go digit,
    policybazaar, policy bazaar, term plan, term insurance, health insurance, bike insurance, car insurance, vehicle insurance, mediclaim, pmjjby, pmsby, new india assurance, united india, national insurance, oriental insurance, assurance, ~policy, ~premium, காப்பீடு`],
  // ── Money put away ──
  ['expense', 'SIP|Investment', `sip, sip amount, sip instalment, monthly sip`],
  ['expense', 'Investment|Investments|Savings', `zerodha, groww, nextbillion, billionbrains, upstox, angel one, angelone, angel broking, 5paisa, icici direct, icicidirect, hdfc securities, kuvera, indmoney, smallcase, paytm money, et money, etmoney, mutual fund, mutual funds, mutualfund, stock, stocks, shares, share market, demat, nse, bse, ipo, nps, national pension, ppf, epf,
    sukanya, fixed deposit, fd, recurring deposit, gold bond, sgb, gold scheme, gold chit, digital gold, gold etf, crypto, bitcoin, coindcx, wazirx, coinswitch, chit, chits, chit fund, chitfund, cheettu, seettu, post office savings, investment, invest, indian clearing, முதலீடு, சீட்டு`],
  // ── Fun, apps, learning ──
  ['expense', 'Movies|Movie|Entertainment', `movie, movies, movie ticket, movie tickets, cinema, cinemas, theatre, theater, theatres, film, pvr, inox, pvr inox, ags cinemas, luxe cinemas, sathyam cinemas, bookmyshow, book my show, bigtree entertainment, ticketnew, ticket new, paytm movies, padam, படம், சினிமா`],
  ['expense', 'Entertainment|Fun|Outing', `game, games, gaming, playstation, xbox, steam games, pubg, bgmi, free fire, dream11, sporta, concert, event ticket, amusement park, theme park, water park, wonderla, vgp, zoo, museum, exhibition, bowling, party, turf, cricket, badminton, football, swimming, outing, picnic, beach, park`],
  ['expense', 'OTT|Subscriptions|Entertainment', `netflix, hotstar, novi digital, jiohotstar, jio hotstar, disney, disney hotstar, prime video, amazon prime, primevideo, sonyliv, sony liv, zee5, sun nxt, sunnxt, aha, jiocinema, jio cinema, spotify, gaana, wynk, jiosaavn, apple music, youtube, youtube premium, youtube music, mx player, audible, kindle unlimited, crunchyroll`],
  ['expense', 'Subscriptions|Apps|Software|Bills', `google one, google storage, google play, googleplay, google workspace, payment to google, icloud, apple com bill, apple services, app store, play store, itunes, microsoft, microsoft 365, office 365, chatgpt, openai, claude, claude ai, anthropic, perplexity, midjourney, canva, adobe, notion, github,
    linkedin, linkedin premium, dropbox, zoom, aws, amazon web services, digitalocean, hostinger, godaddy, bigrock, namecheap, domain, hosting, web hosting, vpn, truecaller, subscription, subscriptions, swiggy one, zomato gold, times prime, ~membership, ~renewal, ~google`],
  ['expense', 'Education|Study|Studies|Course', `school, school fee, school fees, school bus, college, college fee, college fees, university, institute, academy, vidya bhavan, vidyalaya, tuition, tution, tuition fee, coaching, course, courses, course fee, class fee, class fees, udemy, coursera, unacademy, byjus, byju, vedantu, physics wallah, physicswallah, upgrad,
    simplilearn, great learning, nptel, swayam, edx, skillshare, exam, exams, exam fee, exam fees, gate exam, gate application, gate fee, tnpsc, upsc, neet, test series, testbook, adda247, book, books, notebook, notebooks, note book, textbook, book shop, book store, bookstore, stationery, stationary, stationeries, xerox,
    photocopy, print out, printout, printouts, library, semester, sem fees, admission, education, educational, ~class, ~classes, ~fee, ~fees, பள்ளி, கல்லூரி, புத்தகம்`],
  // ── Giving, family ──
  ['expense', 'Wedding|Marriage|Marriage Hall|Gifts', `wedding, marriage, marriage hall, =kalyanam, reception, mandapam, kalyana mandapam, mahal, engagement, bridal, invitation card, wedding card, கல்யாணம், திருமணம்`],
  ['expense', 'Donation|Donations|Charity|Temple|Gifts', `donation, donations, donate, charity, trust, temple, kovil, koil, church, mosque, masjid, hundi, undiyal, =archanai, pooja items, puja items, pooja saman, pooja store, milaap, ketto, giveindia, orphanage, annadhanam, tithe, கோவில், நன்கொடை`],
  ['expense', 'Gifts|Gift', `gift, gifts, gift shop, gift card, birthday gift, wedding gift, marriage gift, return gift, birthday, anniversary, moi, moi panam, bouquet, flowers, flower, greeting card, ferns n petals, hamleys, archies, photo frame, surprise, பரிசு, மொய்`],
  ['expense', 'Family', `~mom, ~mother, ~dad, ~father, ~amma, ~appa, ~wife, ~husband, ~brother, ~sister, ~son, ~daughter, ~family, ~parents, ~அம்மா, ~அப்பா`],

  // ── Money in ──
  ['income', 'Salary', `salary, salaries, sal, sal credit, payroll, wages, stipend, bonus, incentive, arrears, sambalam, monthly pay, சம்பளம்`],
  ['income', 'Dividend|Interest', `interest, int pd, int paid, int credit, credit interest, savings interest, fd interest, vatti, dividend, வட்டி`],
  ['income', 'Freelance', `freelance, freelancer, freelancing, upwork, fiverr, client payment, project payment, side project`],
  ['income', 'Business', `business, sales, commission, profit, shop income, customer payment, day collection`],
  ['income', 'Refund|Cashback|Refund & Cashback|Other Income', `refund, refunds, refunded, cashback, cash back, reversal, reversed, reward, rewards, scratch card, reimbursement, reimbursed, claim, tax refund, prize, olx, sold, rent received, rental income`],
  ['income', 'Gift Received', `gift, gifts, moi, birthday gift, from mom, from dad, ~mom, ~dad, ~amma, ~appa, ~mother, ~father`],
];

// ── Reading a name ─────────────────────────────────────────
const _AC_SKIP = new Set('and the of for a an to at in on my by'.split(' '));                      // little words, left out everywhere
// Bank words that say how money moved, not where. Left out when comparing two names.
const _AC_NOISE = new Set(('upi neft imps rtgs pos ecom ach nach inb mmt bil inft p2m p2a p2p atw vps ips dr cr debit credit debited credited txn tran transaction ref refno no id utr payment payments pay paid received ' +
  'sent send money transfer transferred trf tfr self mob bank ltd limited pvt private llp inc india ind co com www net online merchant order qr from with via mr mrs ms sri shri shree ' +
  'paytm phonepe gpay googlepay bhim ybl ibl axl apl okaxis okhdfcbank okicici oksbi ptsbi ptyes ptaxis yesbank hdfcbank hdfc icici icicibank sbi sbin axis axisbank kotak kotakbank idfc idfcfirst ' +
  'razorpay payu ccavenue cashfree indusind federal canara iob indianbank kvb tmb cub barb cnrb idib ioba utib punb ubin yesb kkbk fdrl ratn airp').split(' '));
// Company words glued to a name on a statement: "SWIGGYLTD", "MAXRETAIL"
const _AC_TAIL = /^(s|es|ltd|limited|pvt|private|india|online|pay|payments?|stores?|retail|orders?|foods?|com|in|app|bill|recharge|upi|seller|fashion|mart|shop|pump|bunk|cabs|ticket|tickets)$/;

function _acWords(s) {
  s = String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/[’'`]/g, '')              // domino's → dominos
    .replace(/\bh\s*&\s*m\b/g, 'hnm').replace(/\b(google|phone|samsung)\s*pay\b|\bauto[\s-]*(debit|pay)\b/g, ' ');
  return (s.match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => !/^\d+$/.test(w) && (w.match(/\d/g) || []).length < 4 && !/^[a-z]{4}0\w{6}$/.test(w) && !_AC_SKIP.has(w));   // no numbers, no IFSC codes
}
// "UPI/DR/5345…/KANNAN STORES 4/HDFC" and "Kannan Stores" are the same shop
function _acKey(s) { return _acWords(s).filter(w => !_AC_NOISE.has(w)).join(' '); }

// ── The list, ready to search ──────────────────────────────
let _acMap = null, _acLong = null;
function _acLoad() {
  _acMap = { expense: new Map(), income: new Map() }; _acLong = { expense: [], income: [] };
  _AC_LIST.forEach(([type, cats, words]) => {
    const topic = { type, cats: cats.split('|') };
    words.split(',').forEach(raw => {
      raw = raw.trim(); const weak = raw[0] === '~', whole = raw[0] === '=', w = _acWords(raw); if (!w.length) return;
      const word = w.join(' '), hit = { topic, word, weak, len: word.replace(/ /g, '').length };
      if (!_acMap[type].has(word)) { _acMap[type].set(word, hit); if (!weak && !whole && hit.len >= 5) _acLong[type].push(hit); }
    });
  });
}
// The best shop / word in a text: the longest one wins ("max life" beats "max"), weak ones come last.
function _acFind(words, type, loose) {
  if (!_acMap) _acLoad();
  const map = _acMap[type]; let best = null;
  const score = h => (h.weak ? 0 : 100) + h.len;
  const take = h => { if (h && (!best || score(h) > score(best))) best = h; };
  for (let i = 0; i < words.length; i++) for (let n = 1; n <= 4 && i + n <= words.length; n++) {
    const g = words.slice(i, i + n).join(' ');
    take(map.get(g) || (g.length > 3 && g.endsWith('s') ? map.get(g.slice(0, -1)) : null));
  }
  if ((best && !best.weak) || !loose) return best;
  // Glued or cut-off names: "SWIGGYLTD", "RELIANCETRENDS", "RAJA HI TECH DIAGNOS", or a word still being typed
  const last = words[words.length - 1] || ''; let near = null;
  _acLong[type].forEach(h => {
    const k = h.word.replace(/ /g, '');
    if (words.some(w => (k.length >= 7 && w.includes(k)) || (w.startsWith(k) && _AC_TAIL.test(w.slice(k.length)))) ||
        (!best && last.length >= 5 && k.length > last.length && k.length <= last.length + 4 && !/^(ticket|photo)$/.test(last) && !h.word.includes(' ') && k.startsWith(last)))
      if (!near || h.len > near.len) near = h;
  });
  ['kfc', 'max', 'uber', 'ola', 'jio', 'lic'].forEach(k => { const w = words.find(x => x.startsWith(k) && _AC_TAIL.test(x.slice(k.length))); if (w && !near && type === 'expense') near = map.get(k); });
  return near || best;
}

// ── What you taught it ─────────────────────────────────────
let _acMem = null;
function _acReset() { _acMem = null; }
// A category was renamed or merged: what you taught goes with it
function _acMoveRules(from, to) { const r = STATE.categoryRules || {}; Object.keys(r).forEach(k => { if (r[k] === from) r[k] = to; }); _acReset(); }
// Once, after the update: before build 753 the add screen remembered every new name as "Food"
// (or "Salary"), its first choice, even when you had not picked it. Forget those where the name
// clearly says something else ("max" → Food). What you pick from now on is always kept.
function _acCleanRules() {
  STATE.settings = STATE.settings || {}; if (STATE.settings.rulesClean) return;
  const r = STATE.categoryRules || {};
  Object.keys(r).forEach(k => {
    const type = r[k] === 'Food' ? 'expense' : r[k] === 'Salary' ? 'income' : null, h = type && _acFind(_acWords(k), type, true);
    if (h && !h.weak && !h.topic.cats.includes(r[k])) delete r[k];
  });
  STATE.settings.rulesClean = 753; _acReset(); saveState();
}
function _acMemory() {
  const tx = STATE.transactions || [], rules = STATE.categoryRules || {}, now = Date.now();
  if (_acMem && _acMem.tx === tx && _acMem.n === tx.length && now - _acMem.at < 4000) return _acMem;
  const cats = typeof getAllCategories === 'function' ? getAllCategories() : CATEGORIES;
  const m = _acMem = { tx, n: tx.length, at: now, cats, type: new Map(cats.map(c => [c.name, c.type || 'expense'])), rule: {}, seen: {}, by: {}, topic: new Map(), used: {} };
  const own = new Set(cats.filter(c => !c.isDefault).map(c => c.name));
  const put = (box, k, cat, w) => { const o = box[k] || (box[k] = {}); o[cat] = (o[cat] || 0) + w; };
  const vote = (words, type, cat) => {                              // "my tea entries are in Snacks" → the next tea shop too
    const h = _acFind(words, type, false); if (!h || h.weak) return;
    if (cat === (type === 'income' ? 'Salary' : 'Food') && !h.topic.cats.includes(cat)) return;   // the add screen's old default, not a choice
    const v = m.topic.get(h.topic) || new Map(); m.topic.set(h.topic, v);
    v.set(cat, (v.get(cat) || new Set()).add(words.join(' ')));
  };
  Object.keys(rules).forEach(k => {
    const cat = rules[k]; if (!m.type.has(cat) || /^others?$/i.test(cat)) return;   // a category that was deleted or renamed
    const w = _acWords(k), key = w.filter(x => !_AC_NOISE.has(x)).join(' '); if (!key) return;
    put(m.rule, key, cat, 1); vote(w, m.type.get(cat) === 'income' ? 'income' : 'expense', cat);
  });
  const names = new Map();
  tx.forEach(t => {
    const type = t.type === 'income' ? 'income' : 'expense', cat = t.category; if (!cat || !m.type.has(cat)) return;
    m.used[cat] = (m.used[cat] || 0) + 1;
    if (!t.description || /^others?$/i.test(cat)) return;
    const id = type + cat + '\u0000' + t.description; names.set(id, [t.description, type, cat, ((names.get(id) || [])[3] || 0) + 1]);
  });
  names.forEach(([d, type, cat, n]) => {
    const w = _acWords(d), key = w.filter(x => !_AC_NOISE.has(x)).join(' '); if (!key) return;
    put(own.has(cat) ? m.rule : m.seen, key, cat, n); vote(w, type, cat);   // a category you made was surely picked by you
  });
  [m.rule, m.seen].forEach((box, i) => Object.keys(box).forEach(k => k.split(' ').forEach(w => { if (w.length > 2) (m.by[w] = m.by[w] || []).push([box, k, i]); })));
  return m;
}
const _acTop = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0];

// A topic → one of your categories
function _acCatOf(topic, m) {
  const v = m.topic.get(topic);
  if (v) {   // your past entries of this kind mostly sit in one category
    const all = [...v.values()].reduce((s, x) => s + x.size, 0), [cat, names] = [...v].sort((a, b) => b[1].size - a[1].size)[0];
    const mine = !(m.cats.find(c => c.name === cat) || {}).isDefault;
    if (names.size / all >= 0.6 && names.size >= (topic.cats.includes(cat) ? 1 : mine ? 2 : 3)) return cat;
  }
  const built = new Set(m.cats.filter(c => c.isDefault).map(c => c.name));
  const have = topic.cats.map(n => m.cats.find(c => c.name.toLowerCase() === n.toLowerCase()) ||
    (built.has(n) ? null : m.cats.find(c => !c.isDefault && _acWords(n).every(w => _acWords(c.name).includes(w))))).filter(Boolean);   // "Medical expenses" is "Medical" too
  return ((have.find(c => !c.isDefault) || have.filter(c => c.isDefault).sort((a, b) => (m.used[b.name] || 0) - (m.used[a.name] || 0))[0]) || {}).name || null;
}

// ── The one function everything uses ───────────────────────
// autoCategory('KFC 2nd street', 'expense') → { cat: 'Food', by: 'list', word: 'kfc' } or null when not sure
function autoCategory(text, type) {
  type = type === 'income' ? 'income' : 'expense';
  const words = _acWords(text); if (!words.length || typeof STATE === 'undefined' || !STATE) return null;
  const m = _acMemory(), fits = c => c && m.type.has(c) && (m.type.get(c) === 'both' || m.type.get(c) === type);
  const out = (cat, by, word) => (fits(cat) ? { cat, by, word } : null);
  const exact = (STATE.categoryRules || {})[String(text).trim().toLowerCase()];
  if (fits(exact) && !/^others?$/i.test(exact)) return out(exact, 'you', String(text).trim());
  const key = words.filter(w => !_AC_NOISE.has(w)).join(' ');
  const pick = o => { const c = Object.keys(o || {}).filter(fits); return c.length ? _acTop(Object.fromEntries(c.map(x => [x, o[x]]))) : null; };
  const taught = pick(m.rule[key]); if (taught) return out(taught, 'you', key);

  const hit = _acFind(words, type, true);
  // A name you taught that is part of this text ("swiggy" in "SWIGGY LIMITED BANGALORE"),
  // unless the text has another known word ("swiggy instamart", "ramesh medicals")
  const has = new Set(key.split(' ')); let part = null, near = null;
  const seen = new Set();
  has.forEach(w => (m.by[w] || []).forEach(([box, k, weak]) => {
    if (seen.has(weak + k)) return; seen.add(weak + k);
    const kw = k.split(' '), inside = kw.every(x => has.has(x)), around = [...has].every(x => kw.includes(x));
    if (!inside && !around) return;
    const len = (inside ? k : key).replace(/ /g, '').length, cat = pick(box[k]); if (!cat || len < 3) return;
    const sure = !weak && inside;
    if (sure && (!part || len > part.len)) part = { cat, len, k, kw };
    if (len >= 4 && (!near || len > near.len || (len === near.len && !weak && near.weak))) near = { cat, len, k, weak };
  }));
  if (part && (!hit || hit.weak || hit.word.split(' ').every(w => part.kw.includes(w)))) return out(part.cat, 'you', part.k);

  // One of your own category names is in the text ("gym fees" → Gym)
  const own = m.cats.filter(c => !c.isDefault && fits(c.name)).map(c => ({ c, w: _acWords(c.name).join(' ') }))
    .filter(x => x.w.length > 2 && (' ' + words.join(' ') + ' ').includes(' ' + x.w + ' ')).sort((a, b) => b.w.length - a.w.length)[0];
  if (own && (!hit || hit.weak || own.w.length >= hit.len)) return out(own.c.name, 'name', own.w);

  if (hit) { const c = _acCatOf(hit.topic, m); if (fits(c) && !hit.weak) return out(c, 'list', hit.word); }
  const before = pick(m.seen[key]); if (before) return out(before, 'seen', key);
  if (near) return out(near.cat, near.weak ? 'seen' : 'you', near.k);
  if (hit) return out(_acCatOf(hit.topic, m), 'list', hit.word);
  const plain = m.cats.find(c => c.isDefault && fits(c.name) && !/^other/i.test(c.name) && words.includes(c.name.toLowerCase()));
  return plain ? out(plain.name, 'name', plain.name) : null;
}
// Same, but always a category name: unsure → "Other" / "Other Income"
function autoCatName(text, type) {
  const g = autoCategory(text, type); if (g) return g.cat;
  return type === 'income' && getAllCategories().some(c => c.name === 'Other Income') ? 'Other Income' : 'Other';
}
