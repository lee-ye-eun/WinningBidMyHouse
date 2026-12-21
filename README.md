# 낙찰! 우리집 — 소개 페이지

경매로 가구를 사고, 집을 꾸며 코인을 모으는 2~4인 보드게임 **「낙찰! 우리집」** 소개 웹페이지입니다.

👉 https://lee-ye-eun.github.io/WinningBidMyHouse/

- 이야기 · 게임 방법(경매 4단계) · 배치 데모(가구 4장을 4×4 판에 끌어다 놓으면 정산 자동 계산)
- 카드 갤러리 43장(가격별 필터, 눌러서 크게 보기) · 게임 종료와 점수 · 룰북 v2 A4 8쪽 미리 보기 + PDF
- 점수 계산기(`calc.html`): 배치한 카드를 찍으면 브라우저 안에서 카드와 자리를 읽어 점수를 계산 · 다르게 읽힌 카드는 「내 카드랑 달라요!」 팝업에서 선택·해제, 자리는 끌어다 놓아 옮김

빌드 도구 없이 `index.html`, `calc.html`과 `js/`, `img/`, `files/`로 이루어져 있고, `main`에 push하면 GitHub Actions(`.github/workflows/pages.yml`)가 GitHub Pages로 배포합니다.

로컬에서 보기:

```bash
python3 -m http.server 8123
```
