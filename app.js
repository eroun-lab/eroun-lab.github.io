/* 이로운연구소 허브 — 출시 예정 카드 안내 토스트 */
(function () {
  "use strict";

  var teaser = document.getElementById("teaser");
  var toast = document.getElementById("toast");
  if (!teaser || !toast) return;

  var timer = null;

  function show(message) {
    toast.textContent = message;
    toast.classList.add("show");
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      toast.classList.remove("show");
      timer = null;
    }, 3600);
  }

  teaser.addEventListener("click", function () {
    show("「먹어도돼?」는 2027년 1월 1일에 공개됩니다.");
  });
})();
