/*
 * Toll PH version history, newest first. The first entry is the version the
 * app shows in its header badge. Add a new entry at the top for every
 * published change; keep each line plain-language, with a bold summary first.
 *
 * Phase: public beta (anyone can use it; not yet confirmed by real drivers on
 * real trips). 1.0 is for when that has happened and nothing was found wrong.
 */
window.TOLLPH_PHASE = "Public beta";
window.CHANGELOG = [
  {
    version: "0.17.0", date: "2026-11-29", title: "Trip links carry your map link",
    items: [
      ["Map links travel with the trip.", "If your trip came from a Google Maps or Waze link, \"Copy link to this trip\" now includes it. Whoever opens it sees the same \"Get on / Get off\" summary, a link to open the route in the map app, and the Copy Google Maps link button."],
      ["Only real map links are accepted.", "A trip link only brings in Google Maps or Waze addresses; anything else is ignored."],
      ["Feedback stays private.", "The trip link added to feedback leaves the map link out, since feedback on GitHub is public."]
    ]
  },
  {
    version: "0.16.0", date: "2026-11-29", title: "Trip links carry your fuel figures",
    items: [
      ["Shared trips include fuel.", "\"Copy link to this trip\" now also carries your km per litre, fuel price and total trip km, so whoever opens it sees the same fuel + toll total."],
      ["Your own settings stay yours.", "Opening someone's link shows their fuel figures for that trip without replacing the km per litre and price you saved. Saved vehicles, map links and RFID numbers are never put in a link."]
    ]
  },
  {
    version: "0.15.0", date: "2026-11-29", title: "Easier to read",
    items: [
      ["Neater separators.", "The dots between words (\"ONE WAY · CLASS 1\") no longer run into the next word."],
      ["Notes that fit your direction.", "\"SLEX ends here, STAR continues\" now shows only when you exit at Sto. Tomas going south, not when you get on there heading to Manila. Two outdated notes that said NLEX and CALAX weren't in the app are fixed."],
      ["Shorter toll step.", "Each toll now shows the road and distance; when it's paid and how the fare was worked out are under \"About this toll\"."],
      ["Hints you can read.", "The search box and trip-km box hints no longer get cut off on phones."],
      ["Rate dates as a table.", "The footer's long line of road dates is now a small fold-out table."]
    ]
  },
  {
    version: "0.14.0", date: "2026-11-29", title: "Screenshots in feedback, tidier Find a place",
    items: [
      ["Add a screenshot to your feedback.", "Pick a picture on the Send feedback page. On phones, Email sends it through your share menu with the picture attached; on GitHub, the app tells you where to add it."],
      ["Find a place is easier to read.", "After a map link or town search you now get a short \"Get on / Get off\" summary instead of a long paragraph, with any warning in its own box."],
      ["Cleaner search results.", "Each result shows what it is and where it leads on separate lines, with the From / To / + Stop buttons underneath so the text isn't squeezed. Old messages clear when you start a new search."]
    ]
  },
  {
    version: "0.13.1", date: "2026-11-29", title: "Trip links stay up to date",
    items: [
      ["The page address follows your trip.", "If you opened the app from a trip link and then changed the trip (pasted a map link or picked another exit), the address bar kept the old trip, so refreshing brought it back. It now updates with the trip on screen."]
    ]
  },
  {
    version: "0.13.0", date: "2026-11-29", title: "Copy your map link again",
    items: [
      ["Copy the Google Maps or Waze link you pasted.", "When a trip came from a map link, a new button under \"Copy link to this trip\" copies that same link, so you can send the directions along with the toll. It's kept only while the page is open and is never saved or added to the trip link, since it can show addresses."]
    ]
  },
  {
    version: "0.12.1", date: "2026-11-29", title: "Better exit near your destination",
    items: [
      ["The exit now matches where you're actually going.", "The app used to measure local driving from the middle of the town, so two exits could look equally close. It now allows for how near your destination is to each exit. A trip to Malugay St in Makati now exits Skyway at Buendia, like Google Maps, instead of the SLEX at-grade road at Magallanes."]
    ]
  },
  {
    version: "0.12.0", date: "2026-11-09", title: "STAR Tollway added",
    items: [
      ["STAR Tollway is in.", "Sto. Tomas to Lipa and Batangas City, at the July 2026 rates (Sto. Tomas to Batangas City is ₱121 for cars). It joins SLEX at Sto. Tomas, so trips from Manila to Batangas now show both tolls."],
      ["Trips from Quezon to Batangas now find STAR.", "Searching from Quezon towns to Taal used to say no toll road was needed. It now picks STAR when it's on the way."],
      ["Smarter entry and exit, using real roads.", "When you search for a town or paste a map link, the app now compares real driving times on local roads (from OpenStreetMap) instead of straight lines, and picks the fastest whole trip like your map app does. Quezon to Taal now gets on STAR at Ibaan, and trips around Manila Bay no longer cut across the water."],
      ["Checked against Google Maps.", "On 9 test trips the app now picks the same entry and exit as Google Maps on 6 (it was 4), and picks the plaza next door on the other 3."],
      ["Clearer message when no road fits.", "When none of the app's roads suit a trip, it now says exactly that, instead of saying the trip needs no toll road. Google Maps may still use a road the app doesn't have yet."],
      ["Going from SLEX straight onto STAR may cost a little less than shown.", "The app adds the SLEX and STAR tolls together. One fare site prices the through trip about ₱8 lower; this will be fixed once an official through-fare table is found."]
    ]
  },
  {
    version: "0.11.0", date: "2026-10-18", title: "One search box for everything",
    items: [
      ["Plus Codes work in Find a place.", "Paste an address from Google Maps with a Plus Code, like \"Ayala Avenue, H268+X3Q, Makati City\", or just the code. The app finds the spot and the nearest toll plaza. Add the town after a short code if it's outside Metro Manila."],
      ["Paste map links into Find a place.", "Google Maps and Waze links, short ones included, now go in the same box. The separate link box is gone."],
      ["Add a stop straight from search.", "Every result now has From, To and + Stop. Stops fall into driving order on their own, whichever order you add them."]
    ]
  },
  {
    version: "0.10.1", date: "2026-10-18", title: "Short Google Maps links work",
    items: [
      ["Paste the short link Google Maps gives you.", "Links like maps.app.goo.gl/… now fill in your toll entry and exit straight away, so there's no need to open them in a browser first. The app opens the short link through its own small relay, which only reads Google Maps links and keeps nothing."]
    ]
  },
  {
    version: "0.10.0", date: "2026-10-17", title: "Add a stop, and send feedback",
    items: [
      ["Add a stop.", "Tap \"+ Add a stop\" between From and To to plan a trip where you get off and back on, like lunch in Calamba on the way to Batangas. Up to 3 stops. The app prices each part and shows how much the stop adds, since getting back on starts a new toll."],
      ["Send feedback or report a bug.", "A button at the bottom of every tab. Pick Bug, Suggestion or Feedback and type your message. It opens on GitHub ready to send, or by email if you don't have a GitHub account."],
      ["Shared trip links always open the website.", "Links copied from the app now point to the public website, and they keep your stops."]
    ]
  },
  {
    version: "0.9.2", date: "2026-10-17", title: "Google Maps links read correctly",
    items: [
      ["Pasted Google Maps links now start in the right place.", "Some links, such as a trip from a named place to your current location or a dropped pin, showed the wrong toll entry. They now use the start in the link."],
      ["No more silent guesses.", "If the app can't tell where a link's trip starts, it says so instead of keeping the entry you picked before."]
    ]
  },
  {
    version: "0.9.1", date: "2026-10-17", title: "GCash only, for now",
    items: [
      ["Buy me a coffee now offers GCash only.", "PayPal and Wise were taken off because their pages show the owner's full legal name. They may come back with a page that shows a chosen name instead."]
    ]
  },
  {
    version: "0.9.0", date: "2026-10-17", title: "Search any town, and buy me a coffee",
    items: [
      ["Search by town or city.", "Type a town that isn't on an exit sign, like Pagbilao or Lucena, and the app picks the nearest toll entry or exit and says how far it is. Pick towns for both ends and it chooses the best pair. Covers about 370 towns and cities across Metro Manila, Central Luzon and Southern Luzon (from OpenStreetMap)."],
      ["Buy me a coffee.", "A coffee button at the bottom of every tab, and a mug on the sign, open a page for supporting the app. Completely optional."]
    ]
  },
  {
    version: "0.8.0", date: "2026-10-17", title: "Public website and a new look",
    items: [
      ["Toll PH is now a public website.", "Anyone can open it at emjiramos.github.io/toll-ph with no login, and trip links you share open for anyone."],
      ["A new look based on expressway signs.", "Green sign panels, the fare on a yellow toll board, and a typeface modelled on highway lettering."],
      ["Tested on an Android phone, with four fixes.", "Taps on the map no longer land on the wrong plaza (the prompt above the map keeps one height), plaza names no longer pile on top of each other, the map no longer traps page scrolling, and sign corners are round on older phones too."],
      ["Version number and this What's new screen.", "Tap the version badge at the top to see what changed."]
    ]
  },
  {
    version: "0.7.0", date: "2026-10-17", title: "Google Maps and Waze links, clearer fuel cost",
    items: [
      ["Paste a Google Maps or Waze link.", "The app reads where your trip starts and ends and picks the nearest toll entry and exit. Short links (maps.app.goo.gl) can't be opened by the page itself, so it explains how to get the full link."],
      ["Fuel cost as a short list.", "Fuel, tolls and the distance used, instead of one long sentence."],
      ["Type the trip km from Google Maps.", "Fuel then covers the whole trip, including roads to and from the expressway."]
    ]
  },
  {
    version: "0.6.0", date: "2026-10-17", title: "NLEX and a clearer map",
    items: [
      ["NLEX added, Balintawak to Sta. Ines.", "Rates from 20 Jan 2026. Coming off Skyway Stage 3 onto NLEX is two separate tolls, and the route says so."],
      ["One Balintawak.", "NLEX's entrance is \"Balintawak (NLEX)\"; Skyway's own exit is now \"A. Bonifacio (Balintawak)\", its signed name, so the two aren't confused."],
      ["A map you can read.", "Main plazas always named, road names on the lines, area names for orientation, step-by-step prompts, and it zooms to your route."],
      ["Popular trips folded away", "behind a button."]
    ]
  },
  {
    version: "0.5.0", date: "2026-10-17", title: "Search, classes, vehicles and sharing",
    items: [
      ["Find a place by name.", "Type Tagaytay, MOA, airport or Nuvali and pick the right exit."],
      ["Class 1, 2 and 3.", "Switch class right on the trip."],
      ["Totals per RFID sticker.", "What Autosweep roads and Easytrip roads each take."],
      ["Fuel and tolls in one total.", ""],
      ["Share a trip by link.", "The link opens with the same From, To, class and round trip."],
      ["Vehicles.", "Save your car's plate, class, fuel use and RFID account numbers, with copy buttons and links to reload online. Saved only on your phone."],
      ["Popular trips.", "One-tap common routes."]
    ]
  },
  {
    version: "0.4.0", date: "2026-10-17", title: "NAIAX, CAVITEX, CALAX and the map",
    items: [
      ["NAIAX with its airport ramps.", "Terminals 1, 2 and 3, Entertainment City and Macapagal."],
      ["CAVITEX and the C5 Link to Taguig.", "The C5 Link has been fully tolled since 9 May 2026."],
      ["CALAX, including Governor's Drive.", "The new west end has been tolled since 9 Aug 2026; only its published fares are included."],
      ["Network map.", "Every toll road at its real position. Tap where you get on, then where you get off."]
    ]
  },
  {
    version: "0.3.0", date: "2026-10-17", title: "A route guide for new drivers",
    items: [
      ["Step-by-step route.", "Which direction, the exits you'll pass and what each would cost, where your exit leads, distance and time, and where the toll is charged."],
      ["Fares from here.", "Pick an entry to see the fare to every exit."],
      ["Price history.", "For example, \"was ₱126 before 1 Jul 2026\"."],
      ["Trip history and driver tips,", "including RFID rules, speed limits and hotlines, all from published sources."]
    ]
  },
  {
    version: "0.2.0", date: "2026-10-17", title: "Skyway and MCX",
    items: [
      ["Skyway Stages 1–2 and MCX added.", "They share one toll table with SLEX, so a trip across them is a single charge."],
      ["Skyway Stage 3 added as its own road,", "joined at Buendia."]
    ]
  },
  {
    version: "0.1.0", date: "2026-10-17", title: "First version: SLEX",
    items: [
      ["SLEX toll calculator.", "Magallanes to Sto. Tomas at the 1 July 2026 rates, checked against TRB-announced fares and Expressway.PH."]
    ]
  }
];
