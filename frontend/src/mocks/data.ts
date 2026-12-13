import type { Advertisement, Category, Surface } from "./types";

/**
 * ВРЕМЕННЫЕ ДАННЫЕ (mock). Структура повторяет API backend; будут заменены запросами
 * к /categories, /map/advertisements, /advertisements на этапе подключения API.
 */

/** Фиксированная «текущая» дата mock-данных: одинаковый результат на сервере и в браузере. */
export const MOCK_NOW = "2026-12-13T09:00:00.000Z";

export const categories: Category[] = [
  { _id: "c1", name: "Услуги", slug: "services", icon: "wrench" },
  { _id: "c2", name: "Работа", slug: "jobs", icon: "briefcase" },
  { _id: "c3", name: "Недвижимость", slug: "real-estate", icon: "home" },
  { _id: "c4", name: "Купля-продажа", slug: "buy-and-sell", icon: "tag" },
  { _id: "c5", name: "Обучение", slug: "education", icon: "book" },
  { _id: "c6", name: "Транспорт", slug: "transport", icon: "car" },
  { _id: "c7", name: "Другое", slug: "other", icon: "dots" },
];

export const surfaces: Surface[] = [
  { _id: "s1", name: "Остановка «Сквер Амира Темура»", address: "пр. Амира Темура, 1", surfaceType: "bus_stop", maxAdvertisements: 20, activeAdvertisementsCount: 14, mapPosition: { x: 47, y: 44 } },
  { _id: "s2", name: "Стена у рынка Чорсу", address: "ул. Навои, 2", surfaceType: "wall", maxAdvertisements: 20, activeAdvertisementsCount: 8, mapPosition: { x: 22, y: 31 } },
  { _id: "s3", name: "Столб у метро «Ойбек»", address: "ул. Ойбек, 17", surfaceType: "pole", maxAdvertisements: 10, activeAdvertisementsCount: 4, mapPosition: { x: 58, y: 63 } },
  { _id: "s4", name: "Фасад ТЦ «City Plaza»", address: "ул. Шахрисабз, 5", surfaceType: "building", maxAdvertisements: 20, activeAdvertisementsCount: 2, mapPosition: { x: 69, y: 34 } },
  { _id: "s5", name: "Остановка «Университет»", address: "ул. Университетская, 4", surfaceType: "bus_stop", maxAdvertisements: 20, activeAdvertisementsCount: 6, mapPosition: { x: 80, y: 18 } },
  { _id: "s6", name: "Стена во дворе на Бешагаче", address: "ул. Бабура, 30", surfaceType: "wall", maxAdvertisements: 15, activeAdvertisementsCount: 3, mapPosition: { x: 34, y: 74 } },
  { _id: "s7", name: "Доска у парка «Анхор»", address: "наб. Анхора, 12", surfaceType: "other", maxAdvertisements: 20, activeAdvertisementsCount: 17, mapPosition: { x: 39, y: 22 } },
  { _id: "s8", name: "Остановка «Юнусабад-4»", address: "ул. Ахмада Дониша, 8", surfaceType: "bus_stop", maxAdvertisements: 20, activeAdvertisementsCount: 1, mapPosition: { x: 62, y: 9 } },
  { _id: "s9", name: "Столб на Мирабадском рынке", address: "ул. Мирабад, 21", surfaceType: "pole", maxAdvertisements: 10, activeAdvertisementsCount: 5, mapPosition: { x: 76, y: 70 } },
];

const ad = (
  _id: string,
  title: string,
  description: string,
  type: Advertisement["type"],
  categorySlug: string,
  surfaceId: string,
  author: string,
  ageDays: number,
  durationDays: number,
  distanceMeters: number,
): Advertisement => {
  const activated = Date.parse(MOCK_NOW) - ageDays * 86_400_000;
  return {
    _id,
    title,
    description,
    type,
    categorySlug,
    surfaceId,
    author,
    activatedAt: new Date(activated).toISOString(),
    expiresAt: new Date(activated + durationDays * 86_400_000).toISOString(),
    distanceMeters,
    gpsVerified: true,
  };
};

export const advertisements: Advertisement[] = [
  ad("a1", "Ремонт стиральных машин на дому", "Выезд мастера в день обращения. Диагностика бесплатно при ремонте, гарантия на работы 6 месяцев.", "virtual_paper", "services", "s1", "Сервис «Мастер+»", 2, 14, 350),
  ad("a2", "Требуется бариста в кофейню", "График 2/2, обучение с нуля, обед за счёт заведения. Кофейня в двух минутах от остановки.", "virtual_paper", "jobs", "s1", "Coffee Point", 1, 14, 350),
  ad("a3", "Сдаётся 2-комнатная квартира", "Свежий ремонт, мебель и техника, 5 минут до метро. Долгосрочно, без посредников.", "photo", "real-estate", "s3", "Дилноза", 4, 30, 1200),
  ad("a4", "Курсы английского для школьников", "Группы до 6 человек, разговорная практика, пробное занятие бесплатно.", "virtual_paper", "education", "s5", "Smart English", 3, 21, 2300),
  ad("a5", "Продаю горный велосипед", "Рама 19\", 27 скоростей, гидравлические тормоза. Состояние отличное, торг у велосипеда.", "photo", "buy-and-sell", "s2", "Азиз", 0, 7, 900),
  ad("a6", "Граффити-мастерская: роспись стен", "Оформим кафе, двор или детскую площадку. Эскиз за 2 дня, работаем с фасадными красками.", "graffiti", "services", "s6", "Street Art Lab", 6, 30, 1600),
  ad("a7", "Грузоперевозки по городу", "Газель с грузчиками, переезды квартир и офисов. Подача от 30 минут.", "virtual_paper", "transport", "s9", "Тез Юк", 5, 14, 2800),
  ad("a8", "Потерялся кот, рыжий, ошейник синий", "Пропал в районе парка 10 декабря. Нашедшему — вознаграждение.", "photo", "other", "s7", "Камила", 2, 7, 600),
  ad("a9", "Набор в секцию плавания", "Дети 6–12 лет, тренер — мастер спорта. Бассейн рядом с остановкой.", "virtual_paper", "education", "s7", "Спорткомплекс «Олимп»", 1, 30, 600),
  ad("a10", "Продажа детской коляски 2 в 1", "Почти новая, полный комплект, дождевик в подарок.", "photo", "buy-and-sell", "s4", "Малика", 3, 14, 1900),
  ad("a11", "Водитель категории B, доставка", "Полный день, свой автомобиль не нужен. Оформление по ТК.", "virtual_paper", "jobs", "s2", "Express Delivery", 2, 21, 900),
  ad("a12", "Мурал «Город будущего»", "Арт-проект района: приходите посмотреть и оставить отзыв художнику.", "graffiti", "other", "s1", "Арт-сообщество Тошкент", 8, 30, 350),
];

export const getSurface = (id: string) => surfaces.find((s) => s._id === id);
export const getCategory = (slug: string) => categories.find((c) => c.slug === slug);
export const getAdvertisement = (id: string) => advertisements.find((a) => a._id === id);
