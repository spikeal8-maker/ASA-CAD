// Original ASA single-line glyphs, ten design units per capital. The baseline is y=10.
const paths: Record<string,string> = {
  '0':'M3 0Q0 0 0 3V7Q0 10 3 10T6 7V3Q6 0 3 0Z',
  '1':'M0 3L3 0V10','2':'M0 2Q.5 0 3 0Q6 0 6 2.5Q6 4 4 6L0 10H6',
  '3':'M0 0H6L2 4H3Q6 4 6 7T3 10Q.5 10 0 8',
  '4':'M4 0L0 7H6M5 4V10','5':'M6 0H1L0 5Q1 4 3 4Q6 4 6 7T3 10Q1 10 0 8',
  '6':'M5 0L1 5Q0 6 0 7Q0 10 3 10T6 7T3 4Q1 4 0 7',
  '7':'M0 0H6L2 10','8':'M3 0C0 0 -1 4 3 5C7 6 7 10 3 10S-1 6 3 5C7 4 6 0 3 0Z',
  '9':'M1 10L5 5Q6 4 6 3Q6 0 3 0T0 3T3 6Q5 6 6 3',
  А:'M0 10L3 0L6 10M1 7H5',Б:'M6 0H0V10H3Q6 10 6 7T3 4H0',
  В:'M0 0V10H3Q6 10 6 7T3 4.5H0H3Q5.5 4.5 5.5 2.2T3 0Z',
  Г:'M0 10V0H5',Д:'M0 12V10H8V12M1 10L2 0H6V10',Е:'M6 0H0V10H6M0 5H4',
  Ж:'M0 0L4 5L0 10M4 0V10M8 0L4 5L8 10',З:'M0 2Q1 0 3 0Q6 0 6 2.4T3 5H2H3Q6 5 6 7.5T3 10Q1 10 0 8',
  И:'M0 0V10L6 0V10',К:'M0 0V10M6 0L0 6M2 4L6 10',Л:'M0 10L2 0H6V10',
  М:'M0 10V0L4 7L8 0V10',Н:'M0 0V10M6 0V10M0 5H6',П:'M0 10V0H6V10',
  Р:'M0 10V0H3Q6 0 6 3T3 6H0',С:'M6 2Q5.5 0 3 0Q0 0 0 3V7Q0 10 3 10Q5.5 10 6 8',
  Т:'M0 0H6M3 0V10',У:'M0 0L3 7M6 0L2 9Q1 10 0 10',
  Ф:'M4 0V10M4 1Q0 1 0 5T4 9T8 5T4 1Z',Х:'M0 0L6 10M6 0L0 10',
  Ц:'M0 0V10H7V12M6 0V10',Ч:'M0 0V3Q0 6 3 6H6M6 0V10',
  Ш:'M0 0V10H8V0M4 0V10',Щ:'M0 0V10H8V0M4 0V10M8 10H9V12',
  Ъ:'M0 0H2V10H5Q8 10 8 7T5 4H2',Ы:'M0 0V10H3Q6 10 6 7T3 4H0M8 0V10',
  Ь:'M0 0V10H3Q6 10 6 7T3 4H0',Э:'M0 2Q.5 0 3 0Q6 0 6 3V7Q6 10 3 10Q.5 10 0 8M2 5H6',
  Ю:'M0 0V10M0 5H3M6 0Q3 0 3 3V7Q3 10 6 10T9 7V3Q9 0 6 0Z',
  Я:'M6 10V0H3Q0 0 0 3T3 6H6M3 6L0 10',
  D:'M0 0V10H2Q6 10 6 6V4Q6 0 2 0Z',F:'M0 10V0H6M0 5H4',G:'M6 2Q5 0 3 0Q0 0 0 3V7Q0 10 3 10T6 7V5H3',
  I:'M0 0V10',J:'M5 0V7Q5 10 2.5 10Q0 10 0 8',L:'M0 0V10H6',N:'M0 10V0L6 10V0',
  R:'M0 10V0H3Q6 0 6 3T3 6H0M3 6L6 10',S:'M6 2Q5 0 3 0Q0 0 0 2Q0 4 3 5T6 8Q6 10 3 10Q1 10 0 8',
  U:'M0 0V7Q0 10 3 10T6 7V0',V:'M0 0L3 10L6 0',W:'M0 0L2 10L4 4L6 10L8 0',
  Y:'M0 0L3 5L6 0M3 5V10',Z:'M0 0H6L0 10H6',
  а:'M5 3V10M5 5Q5 3 2.5 3T0 6.5T2.5 10T5 8',б:'M5 0Q0 0 0 5V7Q0 10 2.5 10T5 7T2.5 4T0 7',
  д:'M5 3V10Q5 13 2 13Q1 13 0 12M5 5Q5 3 2.5 3T0 6.5T2.5 10T5 8',
  е:'M0 6H5Q5 3 2.5 3T0 6V7Q0 10 2.5 10Q4 10 5 9',
  и:'M0 3V8Q0 10 2 10Q4 10 5 8M5 3V10',л:'M0 10L1.5 3H5V10',
  н:'M0 3V10M5 3V10M0 6H5',о:'M2.5 3Q0 3 0 6.5T2.5 10T5 6.5T2.5 3Z',
  п:'M0 10V3M0 5Q1 3 3 3Q5 3 5 5V10',р:'M0 3V13M0 5Q0 3 2.5 3T5 6.5T2.5 10T0 8',
  с:'M5 4Q4 3 2.5 3Q0 3 0 6.5T2.5 10Q4 10 5 9',т:'M0 10V3M0 5Q2 1 4 5V10M4 5Q6 1 8 5V10',
  у:'M0 3V8Q0 10 2 10Q5 10 5 8M5 3V10Q5 13 2 13H0',х:'M0 3L5 10M5 3L0 10',
  '.':'M0 9.7V10',',':'M1 9L0 12',':':'M0 4V4.2M0 9V9.2','-':'M0 6H5','+':'M0 6H6M3 3V9',
  '=':'M0 4H6M0 7H6','/':'M0 11L5 -1','(':'M2 -1Q-2 5 2 11',')':'M0 -1Q4 5 0 11',
  '°':'M1.5 0A1.5 1.5 0 1 0 1.51 0Z','±':'M0 4H6M3 1V7M0 10H6','×':'M0 3L6 9M6 3L0 9',
  '*':'M0 1L4 5M0 5L4 1M2 0V6','_':'M0 11H6',' ':'',
};
paths['№']='M0 10V0L5 10V0M8 1A1.6 1.6 0 1 1 7.99 1M6.5 6H10';
paths.Ё=paths.Е+'M1 -2V-1.8M4 -2V-1.8'; paths.ё=paths.е+'M1 1V1.1M4 1V1.1';
paths.Й=paths.И+'M1 -2Q3 0 5 -2'; paths.й=paths.и+'M1 0Q2 2 4 0';
paths.Ø=paths['⌀']=paths['0']+'M0 11L6 -1'; paths.Q=paths['0']+'M3 7L7 11';
for(const [a,b] of Object.entries({A:'А',B:'В',C:'С',E:'Е',H:'Н',K:'К',M:'М',O:'0',О:'0',P:'Р',T:'Т',X:'Х',
  a:'а',c:'с',e:'е',g:'д',n:'п',o:'о',p:'р',u:'и',x:'х',y:'у','–':'-','−':'-','·':'.'})) paths[a]=paths[b];
export function glyph(k:string) {
  const lower=paths[k]===undefined && k!==k.toUpperCase();
  const letter=lower?k.toUpperCase():k;
  const path=paths[letter];
  const width=k==='№'?10:'I.,:'.includes(letter)?1:'1()°'.includes(letter)?3:'ЖМФШЩЪЫЮMWт'.includes(letter)?8:
    letter===' '?4:'аебдилнопрусухacegnopuxy'.includes(letter)?5:6;
  return {path,width,lower};
}
