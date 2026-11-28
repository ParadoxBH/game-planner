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

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline /> {/* Reseta o CSS padrão do navegador */}
        <EventFilterProvider>
          {/* basename = base do Vite: "/" em produção, "/game-planner/" no dev local. */}
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <RoutesPage />
          </BrowserRouter>
        </EventFilterProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
