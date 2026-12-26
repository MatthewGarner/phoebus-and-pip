// Small bookplate illustrations for the two names in the chooser.
export function portrait(pip) {
  const ink = pip ? '#91452b' : '#332735';
  return '<svg viewBox="0 0 80 72" aria-hidden="true">' +
    '<path fill="'+ink+'" d="M10 38Q6 7 12 4Q18 2 31 15Q40 12 49 15Q64 2 69 4Q75 6 70 38Q80 66 40 68Q0 66 10 38"/>' +
    '<path fill="'+(pip?'#ed9948':'#373342')+'" d="M13 35Q9 4 15 8L31 19Q40 15 49 19L65 8Q71 6 67 35Q79 63 40 65Q1 64 13 35"/>' +
    '<path fill="#df9380" d="M16 28 14 12 25 22ZM64 28 66 12 55 22Z"/>' +
    (pip?'<path fill="#af582c" d="M36 17q4 22 8 0m-17 1q5 14 6 9l-1-11m16 0-1 11q1 5 6-9M12 35l10 2-11 3m57-5-10 2 11 3"/>':'<path fill="#ffefda" d="M40 30Q40 50 17 49Q15 63 40 65L62 51Q46 46 40 30Z"/>')+
    '<path fill="#fff1d7" d="M21 53Q22 47 40 45Q58 47 59 53Q55 65 40 65Q25 65 21 53"/>' +
    '<g fill="none" stroke="#211e27" stroke-linecap="round" stroke-width="3"><path d="M20 39q5 6 11 0m18 0q5 6 11 0"/></g>' +
    '<path fill="'+ink+'" d="M35 50q5-4 10 0l-5 4Z"/><path d="M33 55q4 3 7-1 3 4 7 1" stroke="'+ink+'" stroke-width="2" fill="none"/>' +
    '<path stroke="#ba9978" fill="none" stroke-width="1.6" d="m28 53-25-4m25 7L4 59m48-6 25-4m-25 7 24 3"/></svg>';
}

// Chapter illustrations are also used as the four volume stamps.
const marks = {
  Spring: '<path fill="#91bd85" d="M18 34Q6 34 3 25Q12 23 18 34M20 32Q18 24 33 22Q31 31 20 32"/><path fill="#ffb695" d="M16 3Q21-1 24 7Q34 10 26 18Q30 27 19 24Q9 29 10 19Q0 13 10 9Q9 2 16 3"/><path fill="#df7066" d="M13 11Q19 5 24 12Q28 19 17 20Q9 20 13 11"/><circle fill="#ffe698" cx="18" cy="14" r="3.5"/>',
  Summer: '<circle cx="18" cy="18" r="9" fill="#ffbf58"/><circle cx="18" cy="18" r="6" fill="#ffe184"/><path stroke="#ffca6d" stroke-width="3" stroke-linecap="round" d="M18 2v4m0 24v4M2 18h4m24 0h4M7 7l3 3m16 16 3 3M7 29l3-3m16-16 3-3"/>',
  Autumn: '<path fill="#f39051" d="M17 30Q2 24 5 8L10 11L13 3Q21 9 20 13Q26 8 32 7Q31 28 17 30"/><path stroke="#ffdb7c" fill="none" stroke-width="2" d="M12 35L25 15M17 27L12 16M18 25L25 22"/>',
  Winter: '<g stroke="#c6e9fa" fill="none" stroke-width="2.3" stroke-linecap="round">'+[0,60,120].map(a=>'<path transform="rotate('+a+' 18 18)" d="M18 2v32M13 5l5 5 5-5M13 31l5-5 5 5"/>').join('')+'</g>',
};

export const emblem = season => '<svg class="season-mark" viewBox="0 0 36 36" aria-hidden="true">'+marks[season]+'</svg>';
