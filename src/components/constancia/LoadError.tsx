import { Button } from "@/components/ui/button";
import { useApp } from "@/lib/app-store";

export function LoadErrorNotice() {
  const { retryLoad } = useApp();
  return (
    <div role="alert" className="space-y-3 rounded-2xl bg-destructive-soft p-4 text-destructive">
      <p>No pudimos cargar tu cuenta. Revisa tu conexión e inténtalo de nuevo.</p>
      <Button type="button" variant="destructive" size="sm" onClick={retryLoad}>
        Reintentar
      </Button>
    </div>
  );
}
