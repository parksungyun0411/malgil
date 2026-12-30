// 결과 공유 글. 어떤 말을 눌렀는지는 밝히지 않고 소리 낸 모음만 적는다.
export function shareText({ title, word, count, par, chant, url, lang }) {
  const score = lang === 'en'
    ? `${count} moves (shortest ${par})${count <= par ? ' ◎' : ''}`
    : `${count}수 (최소 ${par}수)${count <= par ? ' ◎' : ''}`;
  return [`${title} 「${word}」`, score, chant, url].join('\n');
}
