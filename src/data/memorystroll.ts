// 기억산책 앱 이름의 단일 소스. 이름이 바뀌면 NAME 두 줄만 고치면 /memorystroll/ 네 쪽과 머리글에 모두 반영된다.
// 주소(/memorystroll/)와 앱 식별자(com.seanson.memorystroll)는 이름이 바뀌어도 그대로 둔다.
export const NAME = {
  ko: '기억산책',
  en: 'Memory Stroll',
};

/** 한국어 이름 끝 글자에 받침이 있는가(한글이 아니면 없는 것으로 본다). */
const last = NAME.ko.charCodeAt(NAME.ko.length - 1) - 0xac00;
const batchim = last >= 0 && last < 11172 && last % 28 !== 0;

/** 조사를 붙인 한국어 이름. 받침에 따라 저절로 골라진다. */
export const KO = {
  은는: NAME.ko + (batchim ? '은' : '는'),
  이가: NAME.ko + (batchim ? '이' : '가'),
  을를: NAME.ko + (batchim ? '을' : '를'),
};
