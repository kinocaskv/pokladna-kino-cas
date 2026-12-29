// Druhové ikony zboží bez pozadí (SVG) — používají se tam, kde není originální
// packshot značky. Ikona nikdy nenahrazuje konkrétní značkový produkt.
window.POS_ICONS = (function () {
  const P = {
    coffee: '<path d="M4 9h13v6a5 5 0 0 1-5 5h-3a5 5 0 0 1-5-5V9z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M7 3c0 1-1 1.2-1 2.2M11 3c0 1-1 1.2-1 2.2" stroke-linecap="round"/>',
    icedcoffee: '<path d="M6 3h12l-1.6 18H7.6L6 3z"/><path d="M6.8 9h10.4M12 3l2-2" stroke-linecap="round"/><circle cx="9.5" cy="14" r="1.6"/><circle cx="14" cy="16.5" r="1.6"/>',
    tea: '<path d="M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5z"/><path d="M17 11h1a2.5 2.5 0 0 1 0 5h-1.2"/><path d="M9 10l6-6M12 7l3 1-1 3" stroke-linecap="round"/>',
    matcha: '<path d="M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5z"/><path d="M6 13c2-1.4 4-1.4 6 0s3.5 1.2 5 .2" stroke-linecap="round"/><path d="M14 3l3 4" stroke-linecap="round"/>',
    milk: '<path d="M9 3h6v3l1.5 3v11a1.5 1.5 0 0 1-1.5 1.5H9A1.5 1.5 0 0 1 7.5 20V9L9 6V3z"/><path d="M7.5 13h9"/>',
    syrup: '<path d="M10 2h4v4l2 3v12a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 21V9l2-3V2z"/><path d="M8 14h8"/>',
    chocolate: '<path d="M4 10h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5z"/><path d="M7 13.5c1.5-2 3.5-2 5 0M17 11h1a2.5 2.5 0 0 1 0 5h-1" stroke-linecap="round"/>',
    cola: '<path d="M9 2h6M10 2v4l2 3v12a1.5 1.5 0 0 1-1.5 1.5h-1A1.5 1.5 0 0 1 8 21V9l2-3V2z" transform="translate(1.5 0)"/><path d="M9.5 13h5"/>',
    water: '<path d="M12 3c3.5 4.2 6 7.6 6 11a6 6 0 1 1-12 0c0-3.4 2.5-6.8 6-11z"/><path d="M9.5 14.5a2.8 2.8 0 0 0 2 3.2" stroke-linecap="round"/>',
    juice: '<path d="M7 8h10v12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20V8z"/><path d="M7 8l2.5-4h5L17 8"/><path d="M12 4V2.2" stroke-linecap="round"/><circle cx="12" cy="14.5" r="2.6"/><path d="M12 12.4c.2-1 .9-1.7 2-1.9 0 1.1-.7 1.9-2 1.9z"/>',
    lemonade: '<path d="M5 8h14l-1.8 13H6.8L5 8z"/><circle cx="16.5" cy="5.5" r="3.2"/><path d="M16.5 2.3v6.4M13.3 5.5h6.4M14.2 3.2l4.6 4.6M18.8 3.2l-4.6 4.6"/>',
    energy: '<path d="M8 2h8l1 20H7L8 2z"/><path d="M12.8 6l-2.6 5h2.2l-1.6 5 4.4-6.4h-2.4l1.8-3.6h-1.8z" fill="currentColor" stroke="none"/>',
    kids: '<path d="M7 7h10v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20V7z"/><path d="M7 7l3-4h4l3 4M10 12h4M10 16h4" stroke-linecap="round"/>',
    popcorn: '<path d="M6 10h12l-1.7 11H7.7L6 10z"/><path d="M9 10c-1.8 0-3-1.3-3-2.8C6 5.6 7.3 4.5 8.8 4.7 9.3 3.4 10.5 2.6 12 2.6s2.7.8 3.2 2.1c1.5-.2 2.8.9 2.8 2.5 0 1.5-1.2 2.8-3 2.8" stroke-linecap="round"/><path d="M10 10l.8 11M14 10l-.8 11"/>',
    nachos: '<path d="M3 13h18l-2.2 7a2 2 0 0 1-2 1.4H7.2a2 2 0 0 1-2-1.4L3 13z"/><path d="M6 13l2-5 3 3 3-6 3 5 2-3 1 6" stroke-linejoin="round"/>',
    chips: '<path d="M6 4h12l1.5 17h-15L6 4z"/><path d="M6 9h12.6M9 4c1 2 5 2 6 0" />',
    nuts: '<circle cx="9" cy="14" r="5"/><circle cx="16" cy="16" r="4.4"/><path d="M9 9c.6-1.8 2.4-2.6 4-2" stroke-linecap="round"/>',
    sticks: '<path d="M5 19L17 5M9 20L20 8M4 14l11-11" stroke-linecap="round"/><path d="M15 18l4 2M18 12l3 1" stroke-linecap="round"/>',
    bruschetta: '<path d="M4 15c0-2 1.5-3 3.5-3h9c2 0 3.5 1 3.5 3s-1.5 4-3.5 4h-9C5.5 19 4 17 4 15z"/><circle cx="9" cy="10" r="2.2"/><circle cx="14.5" cy="9.5" r="2.2"/><path d="M11 7l1-2" stroke-linecap="round"/>',
    combo: '<path d="M4 11h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4z"/><path d="M6 11l1.2-6h9L17.5 11M19 8h2v9h-2.4" stroke-linejoin="round"/>',
    sandwich: '<path d="M3 10l9-5 9 5-9 5-9-5z"/><path d="M3 14.5c3 1.8 6 1.8 9 0s6-1.8 9 0M4 18.5h16" stroke-linecap="round"/>',
    croissant: '<path d="M12 6c4-2.5 8 .5 8 4.5 0 2-1.2 3-2.8 3.4C18 15 18 17 16.5 18c-1.2.8-3 .5-4.5-.5-1.5 1-3.3 1.3-4.5.5C6 17 6 15 6.8 13.4 5.2 13 4 12 4 10.5 4 6.5 8 3.5 12 6z" stroke-linejoin="round"/>',
    cheese: '<path d="M3 16L12 6l9 6v6a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-2z"/><circle cx="10" cy="14.5" r="1.6"/><circle cx="15.5" cy="16.5" r="1.2"/>',
    jar: '<path d="M8 3h8M9 3v3l-1.5 2.5V20A1.5 1.5 0 0 0 9 21.5h6A1.5 1.5 0 0 0 16.5 20V8.5L15 6V3"/><path d="M8 13c2.7 1.6 5.3 1.6 8 0" stroke-linecap="round"/>',
    cake: '<path d="M4 21h16M5 21v-6h14v6M5 15c2-1.6 4-1.6 7 0 3-1.6 5-1.6 7 0M12 11V8M12 5.5a1.3 1.3 0 1 0 0-.01" stroke-linecap="round"/>',
    cocktail: '<path d="M4 5h16l-8 9-8-9z"/><path d="M12 14v6M8 21h8M5 5l3-2.5L10 5" stroke-linecap="round"/>',
    wine: '<path d="M7 3h10v5a5 5 0 0 1-10 0V3z"/><path d="M7 6h10M12 13v7M8.5 21h7" stroke-linecap="round"/>',
    beer: '<path d="M5 8h12v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V8z"/><path d="M17 11h1.5a2.8 2.8 0 0 1 0 5.6H17M5 8c0-2 1.5-2.6 2.5-3.6C8.3 3.5 10 3 11 3.7 12 3 13.7 3.4 14.5 4.4 15.6 5 17 6 17 8" stroke-linecap="round"/><path d="M8.5 12v5M12 12v5" stroke-linecap="round"/>',
    shot: '<path d="M6 4h12l-1.5 16h-9L6 4z"/><path d="M6.8 10h10.4"/>',
    espresso: '<path d="M5 10h11v4a4 4 0 0 1-4 4h-3a4 4 0 0 1-4-4v-4z"/><path d="M16 11h1a2.2 2.2 0 0 1 0 4.4h-1.2"/><path d="M3.5 21h14" stroke-linecap="round"/><path d="M8 3.5c0 1-.8 1.3-.8 2.3M12 3.5c0 1-.8 1.3-.8 2.3" stroke-linecap="round"/>',
    lungo: '<path d="M5 7h12v7a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V7z"/><path d="M17 8.5h1a2.6 2.6 0 0 1 0 5.2h-1"/><path d="M8.5 3.5c0 1-.8 1.2-.8 2.2M12.5 3.5c0 1-.8 1.2-.8 2.2" stroke-linecap="round"/>',
    doppio: '<path d="M2.5 11h8v3.5a3.5 3.5 0 0 1-3.5 3.5h-1a3.5 3.5 0 0 1-3.5-3.5V11z"/><path d="M13.5 11h8v3.5a3.5 3.5 0 0 1-3.5 3.5h-1a3.5 3.5 0 0 1-3.5-3.5V11z"/><path d="M5.5 4c0 1-.7 1.2-.7 2.2M8.5 4c0 1-.7 1.2-.7 2.2M16 4c0 1-.7 1.2-.7 2.2M19 4c0 1-.7 1.2-.7 2.2" stroke-linecap="round"/><path d="M2 21.5h20" stroke-linecap="round"/>',
    cappuccino: '<path d="M4 12.5h13V16a4.5 4.5 0 0 1-4.5 4.5h-4A4.5 4.5 0 0 1 4 16v-3.5z"/><path d="M4 12.5c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5"/><circle cx="8.3" cy="10.3" r=".5" fill="currentColor" stroke="none"/><circle cx="11.8" cy="9.4" r=".5" fill="currentColor" stroke="none"/><circle cx="14.6" cy="10.6" r=".5" fill="currentColor" stroke="none"/><path d="M17 13.3h1a2.4 2.4 0 0 1 0 4.8h-1.2"/>',
    latteglass: '<path d="M6.5 4h11l-1.2 16.2a1.8 1.8 0 0 1-1.8 1.6h-5A1.8 1.8 0 0 1 7.7 20.2L6.5 4z"/><path d="M6.9 8.2h10.2M7.4 13.2h9.2"/><path d="M8 4c1.3-1.6 6.7-1.6 8 0" stroke-linecap="round"/>',
    mug: '<path d="M5 9h11v9a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 5 18V9z"/><path d="M16 11h1.4a2.8 2.8 0 0 1 0 5.6H16"/><path d="M8 3.5c0 1.2-1 1.4-1 2.5M12 3.5c0 1.2-1 1.4-1 2.5" stroke-linecap="round"/>',
    flatwhite: '<path d="M4 10.5h13v3a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6v-3z"/><path d="M17 11.5h1a2.5 2.5 0 0 1 0 5h-1.3"/><ellipse cx="10.5" cy="10.5" rx="4.6" ry="1.15"/><circle cx="10.5" cy="10.5" r=".95" fill="currentColor" stroke="none"/><path d="M3.5 22h15" stroke-linecap="round"/>',
    winebottle: '<path d="M10 2h4v5l2 3v11a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 8 21V10l2-3V2z"/><path d="M8 14.5h8"/>',
    flute: '<path d="M8 3h8v6a4 4 0 0 1-8 0V3z"/><path d="M8 5.8h8"/><circle cx="10.4" cy="7.6" r=".55" fill="currentColor" stroke="none"/><circle cx="13.4" cy="9.2" r=".55" fill="currentColor" stroke="none"/><path d="M12 13v7M8.5 21h7" stroke-linecap="round"/>',
    spritz: '<path d="M6 4.5h12V8a6 6 0 0 1-12 0V4.5z"/><path d="M12 14.5V20M8.5 21h7" stroke-linecap="round"/><path d="M14.5 4.5L17 2" stroke-linecap="round"/><circle cx="18" cy="7" r="2.3"/>',
    highball: '<path d="M6 3h12v18H6z"/><path d="M6 9h12"/><path d="M8.8 15.5l2-3 2.2 3 2.2-3 1.8 2.6" stroke-linejoin="round"/><path d="M14.5 3L16.5 1" stroke-linecap="round"/>',
    tray: '<path d="M4 18.5h16"/><path d="M5 18.5a7 7 0 0 1 14 0"/><path d="M12 11.5v-1"/><circle cx="12" cy="8.8" r="1.1"/><path d="M2.5 21.5h19" stroke-linecap="round"/>',
    pie: '<path d="M3 12.5h18l-1.8 7.3a1.8 1.8 0 0 1-1.7 1.4H6.5a1.8 1.8 0 0 1-1.7-1.4L3 12.5z"/><path d="M3 12.5c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" stroke-linecap="round"/><path d="M11 9c1.5-2.5 4-3.5 6.5-3.2-.3 2.4-2 4.3-4.5 4.7" stroke-linejoin="round"/>',
    cupcake: '<path d="M6.8 12.5h10.4l-1.6 8.5H8.4L6.8 12.5z"/><path d="M9.6 12.5l.7 8.5M14.4 12.5l-.7 8.5"/><path d="M6.8 12.5a5.2 4.6 0 1 1 10.4 0"/><circle cx="12" cy="5" r="1.3"/>',
    cup: '<path d="M4 10h16v3a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7v-3z"/><path d="M7 10V7a5 5 0 0 1 10 0v3"/>'
  };
  return function icon(name, size) {
    const body = P[name] || P.cup;
    return '<svg viewBox="0 0 24 24" width="' + (size || 44) + '" height="' + (size || 44) +
      '" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + body + '</svg>';
  };
})();

// Ikony spodní navigace aplikace.
window.POS_NAV = (function () {
  const P = {
    sell: '<path d="M4 9.5h16l-1.5 9.3a2 2 0 0 1-2 1.7H7.5a2 2 0 0 1-2-1.7L4 9.5z"/><path d="M8.5 9.5L12 3l3.5 6.5"/><path d="M9 14h6" stroke-linecap="round"/>',
    tables: '<circle cx="12" cy="9.5" r="6.5"/><path d="M12 16v5M7.5 21h9" stroke-linecap="round"/>',
    bell: '<path d="M6 15.5V11a6 6 0 0 1 12 0v4.5l1.6 3.2H4.4L6 15.5z"/><path d="M10 21.5a2.1 2.1 0 0 0 4 0"/>',
    clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.4V12l3.2 2.1" stroke-linecap="round"/>',
    crown: '<path d="M3.5 18.5h17M4 18.5L3 9.5l5.3 3.8L12 5.5l3.7 7.8L21 9.5l-1 9z" stroke-linejoin="round"/>'
  };
  return function navIcon(name, size) {
    const body = P[name] || P.sell;
    return '<svg viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) +
      '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + body + '</svg>';
  };
})();
