/* Исправление для Telegram: там после # в адресе служебные данные, и открывалась старая главная без новых плиток */
"use strict";
(function () {
  if (typeof SCREENS === "undefined" || typeof render !== "function") return;
  render = function () { (SCREENS[cur()] || SCREENS.home)(); };
  render();
})();
