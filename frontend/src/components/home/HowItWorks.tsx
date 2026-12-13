import { Icon, type IconName } from "@/components/ui/Icon";

const STEPS: Array<{ icon: IconName; title: string; text: string }> = [
  { icon: "pin", title: "Выберите поверхность", text: "Остановка, стена или стенд на карте города. На каждой — не больше 20 объявлений." },
  { icon: "camera", title: "Снимите на месте", text: "Камера приложения фиксирует поверхность, GPS-координаты сверяются с её адресом." },
  { icon: "shield", title: "Пройдите модерацию", text: "Модератор проверяет объявление, после одобрения оно появляется на карте на выбранный срок." },
];

export function HowItWorks() {
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {STEPS.map((s, i) => (
        <li key={s.title} className="relative rounded-card border border-ink-200 bg-surface p-5 shadow-card">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-control bg-brand-600 text-white">
              <Icon name={s.icon} size={20} />
            </span>
            <span className="text-sm font-extrabold text-ink-400">Шаг {i + 1}</span>
          </div>
          <h3 className="mt-4 font-extrabold">{s.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-500">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}
