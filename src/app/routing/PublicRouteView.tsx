import type { PublicRoute } from "@/app/routing/publicRoutes";
import { LegalPage } from "@/pages/legal/LegalPage";
import { NotFoundPage } from "@/pages/legal/NotFoundPage";
import { PRIVACY_POLICY, TERMS_OF_SERVICE } from "@/pages/legal/legalContent";

export default function PublicRouteView({ route }: { route: PublicRoute }) {
  if (route === "privacy") return <LegalPage doc={PRIVACY_POLICY} />;
  if (route === "terms") return <LegalPage doc={TERMS_OF_SERVICE} />;
  return <NotFoundPage />;
}
