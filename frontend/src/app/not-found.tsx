import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Icon } from "@/components/ui/Icon";

export default function NotFound() {
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-card bg-signal-100 text-signal-ink">
        <Icon name="pin" size={32} />
      </span>
      <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Здесь ничего не висит</h1>
      <p className="mt-2 max-w-md text-ink-500">Страница не найдена или объявление уже сняли с поверхности.</p>
      <div className="mt-6 flex gap-3">
        <ButtonLink href="/">На главную</ButtonLink>
        <ButtonLink href="/map" variant="outline">
          Открыть карту
        </ButtonLink>
      </div>
    </Container>
  );
}
