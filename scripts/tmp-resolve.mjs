import { createYouTube } from "./lib/youtube.mjs";
const yt = createYouTube(process.env.YT_API_KEY, 600);
const H = {
"Mark Rober":["MarkRober"],"Stuff Made Here":["StuffMadeHere"],"Michael Reeves":["MichaelReeves"],"William Osman":["williamosman"],"colinfurze":["colinfurze"],
"Hacksmith":["theHacksmith","Hacksmith","hacksmithindustries"],"Simone Giertz":["simonegiertz"],"Tom Stanton":["TomStantonEngineering","TomStanton"],
"I Build Stuff":["IBuildStuff","ibuildstuff1","ibuildstuffyt","I-Build-Stuff"],"From Scratch":["FromScratch","fromscratchyt","FromScratchOfficial","from-scratch"],
"Backyard Scientist":["TheBackyardScientist","BackyardScientist"],"Prop Department":["PropDepartment","ThePropDepartment","propdept"],"Make With Miles":["MakeWithMiles"],"I did a thing":["Ididathing","ididathingyt"],
"Blacktail Studio":["BlacktailStudio"],"Studio Flow":["StudioFlow","studioflowyt","studio-flow","studioflowco","studioflowdesign"],"Man Made":["ManMade","manmadeyt","ManMadeCo","man-made","ManMadeChannel"],"Scott Yu-Jan":["ScottYuJan","scottyujan"],"Never Too Small":["nevertoosmall"],"Jeff Hanson":["JeffHanson","jeffhansonart","jeffhansonyt"],
"Veritasium":["veritasium"],"SmarterEveryDay":["smartereveryday"],"Cleo Abram":["CleoAbram"],"Exploring the Simulation":["ExploringTheSimulation","exploringsimulation"],
"Casey Neistat":["casey","caseyneistat"],"Van Neistat":["vanneistat","VanNeistat1"],"Dan Mace":["DanMace"],"Ryan Trahan":["ryan","ryantrahan"],"Max Fosh":["MaxFosh"],"Simon Kim":["SimonKim","simonkimm","simonkimyt"],"Zac Alsop":["ZacAlsop","zacalsop1"],"Kiun B":["KiunB","kiunbyt"],"golfcart":["golfcart","golfcartyt"],"Speeed":["Speeed","speeedco","speeedyt"],"duplee":["duplee","dupleeyt"],"Boke's Day Off":["BokesDayOff","boke"],"PUBLIC":["PUBLIC","publicyt","publicvideos"],"Sickos":["Sickos","sickosyt","thesickos"],"Chavez":["Chavez","chavezyt","chavezvideos"],
"MKBHD":["mkbhd"],"The Studio":["TheStudio","thestudiomkbhd","mkbhdstudio"],"Mrwhosetheboss":["Mrwhosetheboss"],
"MrBeast":["MrBeast"],"WhistlinDiesel":["WhistlinDiesel"],"WhistlinDiesel1000":["WhistlinDiesel1000"],"Eddie Hall":["eddiehallwsm","EddieHall","eddiehallthebeast"],"find404":["find404"],"Jesse James West":["JesseJamesWest"],"Magnus Midtbø":["magnusmidtbo"],"More Magnus":["MoreMagnus"],
"Red Bull":["redbull"],"Outdoor Tom":["OutdoorTom","outdoortom1"],"STORROR":["STORROR","storrorblog"],"Team Fun":["TeamFun","teamfunyt","teamfunofficial"],
"Vookum":["VOOKUM"],"Nico Leonard":["NicoLeonard"],"Mr. Watchman":["MrWatchman","Mr.Watchman"]};
const show = async (name, c, via) => {
  let recent = [];
  try { recent = (await yt.call("playlistItems",{part:"snippet",playlistId:"UU"+c.id.slice(2),maxResults:3})).items.map(i=>i.snippet.publishedAt.slice(0,10)+" "+i.snippet.title.slice(0,60)); } catch {}
  console.log("RES "+JSON.stringify({name,via,id:c.id,title:c.snippet.title,handle:c.snippet.customUrl,subs:+c.statistics.subscriberCount,vids:+c.statistics.videoCount,desc:c.snippet.description.replace(/\s+/g," ").slice(0,130),recent}));
};
for (const [name, hs] of Object.entries(H)) { const got=new Set(); let any=false;
  for (const h of hs) { const c=(await yt.channelByHandle("@"+h)).items?.[0]; if (c && !got.has(c.id)) { got.add(c.id); any=true; await show(name,c,"@"+h); } }
  if (!any) console.log("RES none "+name); }
const old = {"Studio Flow":"UCRPsFkydtetU5S6v4hi-FDA","Man Made":"UCUy7yt8dBzbQ_1zCngFWRtQ","Outdoor Tom":"UCiLW00N3_Qe5yazpDk8xxjA","Mr. Watchman":"UCv2sL-VAAMN8piWatCR_SdA","Casey Neistat":"UCtinbF-Q-fVthA0qrFQTgXQ","Vookum":"UCkSjEY0XyPdPouTs_YqOoQA"};
for (const c of await yt.channels(Object.values(old))) await show(Object.keys(old).find(k=>old[k]===c.id),c,"old");
console.log("RES units "+yt.used);
