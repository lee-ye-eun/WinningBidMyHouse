/* 카드 43장의 원본 표: [이름, 영문 파일명, 가치, 영향판]. 소개 페이지와 점수 계산기가 함께 쓴다.
   Tools/CardArt/make_cards.py의 CARDS와 같다. 고친 뒤에는 Tools/PlacementOptimizer/sync_cards.py를 실행한다. */
const CARDS = [
  ["TV장","TVStand",3,{"TL":1,"T":2,"TR":1,"B":-1}],["괘종시계","GrandfatherClock",5,{"T":-3,"L":-1,"R":-1}],["꽃병","Vase",1,{"T":-1,"B":3}],
  ["냉장고","Refrigerator",5,{"T":1,"B":-3}],["라디오","Radio",2,{"T":-1,"B":2}],["램프","Lamp",2,{"T":-1,"L":1,"R":1,"B":2}],
  ["러그","Rug",2,{"TL":1,"T":2,"TR":1}],["미니스툴","MiniStool",1,{"T":2,"B":-1}],["바구니","Basket",1,{"T":2,"B":1}],
  ["벽난로","Fireplace",5,{"T":1,"L":-2,"R":-2}],["벽등","WallSconce",3,{"T":-2,"B":2}],["상자","Boxes",1,{"T":3,"B":1}],
  ["서랍장","Drawers",3,{"TL":1,"T":2,"TR":1,"B":-1}],["선반","WallShelf",2,{"T":3,"B":-1}],["선인장","Cactus",1,{"TL":-1,"T":-1,"TR":-1,"L":-1,"R":-1,"BL":-1,"B":-1,"BR":-1}],
  ["소파","Sofa",4,{"T":-2,"L":1,"R":1}],["스탠드","FloorLamp",3,{"T":-2,"L":1,"R":1}],["시계","WallClock",2,{"T":-1,"B":2}],
  ["싱크대","Sink",4,{"T":1,"L":1,"R":1,"B":-2}],["안락의자","Armchair",3,{"T":-1,"L":1,"R":2}],["알람시계","AlarmClock",1,{"T":-1,"B":3}],
  ["액자","PictureFrame",2,{"T":-1,"B":2}],["어항","Fishbowl",3,{"T":-2,"L":-1,"B":2}],["옷걸이","CoatRack",2,{"T":-1,"L":2}],
  ["옷장","Wardrobe",5,{"T":1,"R":-2,"B":-2}],["이층침대","BunkBed",5,{"T":-3,"L":1,"B":-2}],["장식장","ConsoleTable",4,{"TL":1,"T":2,"TR":1,"B":-2}],
  ["전등","PendantLight",3,{"T":-2,"BL":1,"B":2,"BR":1}],["전신거울","FullMirror",3,{"T":-2,"L":1,"R":1}],["정수기","WaterDispenser",3,{"T":-2,"L":1,"R":1}],
  ["찬장","Cupboard",4,{"T":1,"L":1,"B":-2}],["창문","Window",3,{"T":-2,"BL":1,"B":2,"BR":1}],["책장","Bookshelf",4,{"T":1,"R":2,"B":-2}],
  ["촛대","Candelabra",2,{"T":-1,"L":-1,"R":-1,"B":2}],["캣타워","CatTower",4,{"T":-2,"L":2,"R":-1}],["커피머신","CoffeeMachine",3,{"T":-1,"B":2}],
  ["텔레비전","Television",4,{"T":-2,"B":2}],["토스터","Toaster",1,{"T":-1,"B":3}],["피아노","Piano",5,{"T":1,"R":-2,"B":-3}],
  ["행거","ClothesRack",2,{"T":-1,"B":2}],["협탁","Nightstand",2,{"T":3,"L":2,"B":-1}],["화장대","Vanity",4,{"TL":1,"TR":1,"B":-2}],
  ["흔들의자","RockingChair",3,{"T":-1,"L":-1,"R":-1}]
];
if (typeof module !== "undefined") module.exports = CARDS;
