import type { PublicRoute } from "@/app/publicRoutes";
import { LegalPage } from "@/features/legal/LegalPage";
import { NotFoundPage } from "@/features/legal/NotFoundPage";
import { PRIVACY_POLICY, TERMS_OF_SERVICE } from "@/features/legal/legalContent";

export default function PublicRouteView({ route }: { route: PublicRoute }) {
  if (route === "privacy") return <LegalPage doc={PRIVACY_POLICY} />;
  if (route === "terms") return <LegalPage doc={TERMS_OF_SERVICE} />;
  return <NotFoundPage />;
}
