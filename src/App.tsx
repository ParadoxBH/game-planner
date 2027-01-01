import {
  CssBaseline,
  ThemeProvider,
} from "@mui/material";
import "./App.css";
import "leaflet/dist/leaflet.css";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { RoutesPage } from "./RoutesPage";

import { theme } from "./theme/theme";
import { EventFilterProvider } from "./context/EventFilterContext";
import { queryClient } from "./api/queryClient";
import { APP_BASE } from "./i18n/current";
import { HoverPreview } from "./components/preview/HoverPreview";

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline /> {/* Reseta o CSS padrão do navegador */}
        <EventFilterProvider>
          {/* basename = base do Vite com o idioma: "/pt-br/" em produção, "/game-planner/pt-br/" no dev local. */}
          <BrowserRouter basename={APP_BASE}>
            <RoutesPage />
            <HoverPreview />
          </BrowserRouter>
        </EventFilterProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
