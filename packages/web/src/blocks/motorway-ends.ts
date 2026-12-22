/**
 * The two ends of a motorway, a fixed table for its search head (review of #297): the ends tell the motorway heads
 * apart without a live read. The table is derived by rules, never remembered or picked by hand:
 *
 *   Source: the BASt TMC Location Code List (LCL 22.0), Bundesanstalt für Straßenwesen, licence CC BY 4.0, the points
 *   of every motorway as the platform reads them (2026-12-22), recorded in `test/fixtures/lcl/lcl-points.tsv`.
 *
 *   Rules (`test/motorway-ends.test.ts` derives the whole table again by them and fails on any difference):
 *   1. a chain runs from a point with no point before it along each point's next point; a road with no such point is a
 *      ring and has no ends;
 *   2. the longest chain is the road; another chain whose start lies within 30 km of the road's end, or whose end lies
 *      within 30 km of the road's start, is joined to it (a gap a driver bridges on a short detour), again until none
 *      joins; when the chains left over hold more than 10 % of the road's points, the road is in parts too far apart
 *      to name two ends a driver drives between, and it is left out;
 *   3. an end is the first point, from that end inward and within 6 points, that is a junction (LCL class P1.3) or a
 *      border crossing (P3.14) with a place name: not a link, road number, interchange or triangle, end of the road,
 *      airport, fair, port, street or bridge; a port is a word ending in "hafen" after a hyphen or a space (Bremen-
 *      Neustädter Hafen, Frankfurt am Main-Westhafen), so a town that ends so (Heiligenhafen, Ludwigshafen) stays a
 *      place, and a street ring is a word ending in "ring" after one (Offenbach-Taunusring), so Mehring stays; a
 *      trailing compass or part word (Nord, Süd, Ost, West, Mitte, Zentrum, Autobahn) goes; none within 6 points: the
 *      road is left out;
 *   4. two ends that name one place leave the road out;
 *   5. the ends stand in junction-number order, the lower first, as the page's junction list.
 *
 * The names are as the data gives them, a small border place included (Ellund, Elten, Suben), German in every
 * language: none has an exonym in the site's rule (only the large cities have one).
 *
 * Left out, each keeping the head without ends:
 *   A4: 2 parts more than 30 km apart (51 of 158 points outside the longest);
 *   A5: no junction with a place name within 6 points of an end;
 *   A8: 2 parts more than 30 km apart (44 of 188 points outside the longest);
 *   A10: a ring: no point without a point before it;
 *   A14: 2 parts more than 30 km apart (16 of 68 points outside the longest);
 *   A36: no junction with a place name within 6 points of an end;
 *   A39: 2 parts more than 30 km apart (11 of 41 points outside the longest);
 *   A44: 3 parts more than 30 km apart (54 of 122 points outside the longest);
 *   A45: no junction with a place name within 6 points of an end;
 *   A60: 2 parts more than 30 km apart (16 of 39 points outside the longest);
 *   A64: both ends name Trier;
 *   A93: 2 parts more than 30 km apart (14 of 93 points outside the longest);
 *   A98: 2 parts more than 30 km apart (5 of 24 points outside the longest);
 *   A100: no junction with a place name within 6 points of an end;
 *   A103: no junction with a place name within 6 points of an end;
 *   A111: no junction with a place name within 6 points of an end;
 *   A114: no junction with a place name within 6 points of an end;
 *   A115: no junction with a place name within 6 points of an end;
 *   A117: both ends name Waltersdorf;
 *   A255: both ends name Hamburg-Veddel;
 *   A280: both ends name Bunde;
 *   A369: no junction with a place name within 6 points of an end;
 *   A392: no junction with a place name within 6 points of an end;
 *   A553: both ends name Brühl;
 *   A559: both ends name Köln-Gremberghoven;
 *   A573: both ends name Bad Neuenahr;
 *   A659: both ends name Viernheim;
 *   A672: no junction with a place name within 6 points of an end;
 *   A831: both ends name Stuttgart-Vaihingen;
 *   A861: both ends name Rheinfelden;
 *   A864: both ends name Donaueschingen;
 *   A952: both ends name Percha;
 */
export const MOTORWAY_ENDS: Readonly<Record<string, readonly [string, string]>> = Object.freeze({
  A1: ["Heiligenhafen", "Saarbrücken-Von-der-Heydt"],
  A2: ["Oberhausen-Königshardt", "Lehnin"],
  A3: ["Elten", "Suben"],
  A6: ["Saarbrücken", "Waidhaus"],
  A7: ["Ellund", "Füssen"],
  A9: ["Beelitz-Heilstätten", "München-Schwabing"],
  A11: ["Pomellen", "Bernau"],
  A12: ["Friedersdorf", "Frankfurt(Oder)"],
  A13: ["Ragow", "Marsdorf"],
  A15: ["Boblitz", "Forst"],
  A17: ["Dresden-Gorbitz", "Breitenau-Schönwald"],
  A19: ["Rostock", "Wittstock"],
  A20: ["Geschendorf", "Prenzlau"],
  A21: ["Klein-Barkau", "Tremsbüttel"],
  A23: ["Heide", "Hamburg-Eidelstedt"],
  A24: ["Hamburg-Horn", "Kremmen"],
  A25: ["Hamburg-Allermöhe", "Hamburg-Curslack"],
  A26: ["Stade", "Neu Wulmstorf"],
  A27: ["Altenwalde", "Walsrode"],
  A28: ["Leer", "Groß Mackenstedt"],
  A29: ["Voslapp", "Ahlhorn"],
  A30: ["Bad Bentheim", "Bad Oeynhausen"],
  A31: ["Emden", "Gladbeck"],
  A33: ["Osnabrück-Widukindland", "Etteln"],
  A37: ["Hannover-Misburg", "Beinhorn"],
  A38: ["Dramfeld", "Leipzig"],
  A40: ["Straelen", "Dortmund-Hombruch"],
  A42: ["Moers", "Dortmund-Bodelschwingh"],
  A43: ["Senden", "Sprockhövel"],
  A46: ["Heinsberg", "Olsberg"],
  A48: ["Ulmen", "Höhr-Grenzhausen"],
  A49: ["Kassel-Industriepark", "Homberg (Ohm)"],
  A52: ["Elmpt", "Marl-Hamm"],
  A57: ["Goch", "Köln-Ehrenfeld"],
  A59: ["Dinslaken", "Bonn-Pützchen"],
  A61: ["Nettetal", "Hockenheim"],
  A62: ["Nonnweiler-Otzenhausen", "Pirmasens"],
  A63: ["Klein-Winternheim", "Kaiserslautern"],
  A65: ["Mutterstadt", "Wörth-Dorschberg"],
  A66: ["Wiesbaden-Frauenstein", "Eichenzell"],
  A67: ["Rüsselsheim", "Lorsch"],
  A70: ["Werneck", "Kulmbach/Neudrossenfeld"],
  A71: ["Artern", "Schweinfurt"],
  A72: ["Hof", "Zwenkau"],
  A73: ["Suhl", "Feucht"],
  A81: ["Gerchsheim", "Gottmadingen"],
  A92: ["Hallbergmoos", "Deggendorf"],
  A94: ["München-Steinhausen", "Pocking"],
  A95: ["München-Sendling", "Eschenlohe"],
  A96: ["Lindau", "München-Sendling"],
  A99: ["München-Freiham", "Ottobrunn"],
  A113: ["Adlershof", "Schönefeld"],
  A143: ["Halle Neustadt", "Holleben"],
  A210: ["Schacht-Audorf", "Melsdorf"],
  A215: ["Kiel", "Blumenthal"],
  A226: ["Lübeck-Dänischburg", "Lübeck-Siems"],
  A261: ["Hamburg-Marmstorf-Lürade", "Tötensen"],
  A270: ["Bremen-Farge", "Bremen-Ihlpohl"],
  A281: ["Bremen-Airportstadt", "Bremen-Burg-Grambke"],
  A293: ["Oldenburg-Bürgerfelde", "Oldenburg-Etzhorn"],
  A352: ["Langenhagen-Kaltenweide", "Engelbostel"],
  A391: ["Braunschweig-Wenden", "Braunschweig-Gartenstadt"],
  A445: ["Werl", "Neheim"],
  A448: ["Bochum", "Witten-Annen"],
  A480: ["Wettenberg", "Aßlar"],
  A485: ["Gießen-Wieseck", "Langgöns"],
  A516: ["Oberhausen-Sterkrade", "Oberhausen-Eisenheim"],
  A524: ["Duisburg-Rahm", "Lintorf"],
  A535: ["Velbert", "Wuppertal-Dornap"],
  A542: ["Reusrath", "Immigrath"],
  A544: ["Aachen - Rothe Erde", "Würselen"],
  A555: ["Köln-Rodenkirchen", "Bornheim (Rhld.)"],
  A560: ["Siegburg", "Hennef(Sieg)"],
  A562: ["Bonn-Bad Godesberg", "Bonn-Ramersdorf"],
  A565: ["Bonn-Beuel", "Grafschaft"],
  A571: ["Löhndorf", "Ehlingen"],
  A602: ["Trier-Ehrang", "Schweich"],
  A620: ["Wallerfangen", "Saarbrücken-Güdingen"],
  A623: ["Sulzbach-Altenwald", "Saarbrücken-Herrensohr"],
  A643: ["Wiesbaden-Dotzheim", "Mainz-Gonsenheim"],
  A648: ["Frankfurt am Main-Rödelheim", "Frankfurt am Main-Rebstock"],
  A650: ["Friedelsheim", "Oggersheim"],
  A656: ["Mannheim-Neckarau", "Heidelberg-Wieblingen"],
  A661: ["Oberursel", "Egelsbach"],
  A671: ["Wiesbaden/MZ-Amöneburg", "Gustavsburg"],
  A980: ["Waltenhofen", "Durach"],
  A995: ["Unterhaching", "Sauerlach"],
});
