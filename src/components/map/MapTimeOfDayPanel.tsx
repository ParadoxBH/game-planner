import { Paper, Stack, IconButton, Tooltip, Typography, Fade } from "@mui/material";
import { useState, type ReactNode } from "react";
import WbTwilightIcon from "@mui/icons-material/WbTwilight";
import LightModeIcon from "@mui/icons-material/LightMode";
import Brightness4Icon from "@mui/icons-material/Brightness4";
import BedtimeIcon from "@mui/icons-material/Bedtime";
import ScheduleIcon from "@mui/icons-material/Schedule";
import CloseIcon from "@mui/icons-material/Close";
import ClearIcon from "@mui/icons-material/FilterAltOff";
import type { TimeOfDay } from "../../domain/spawn/conditions";
import { usePlatform } from "../../hooks/usePlatform";

/** Os períodos do dia, na ordem em que acontecem, com rótulo e ícone. */
const TIMES_OF_DAY: { value: TimeOfDay; label: string; icon: ReactNode }[] = [
  { value: "dawn", label: "Amanhecer", icon: <WbTwilightIcon sx={{ fontSize: 20, color: "#f48fb1" }} /> },
  { value: "day", label: "Dia", icon: <LightModeIcon sx={{ fontSize: 20, color: "#ffca28" }} /> },
  { value: "dusk", label: "Entardecer", icon: <Brightness4Icon sx={{ fontSize: 20, color: "#ff7043" }} /> },
  { value: "night", label: "Noite", icon: <BedtimeIcon sx={{ fontSize: 20, color: "#9fa8da" }} /> },
];

interface MapTimeOfDayPanelProps {
  activeTimes: TimeOfDay[];
  onToggleTime: (time: TimeOfDay) => void;
  onClearTimes: () => void;
}

/** Horários do mapa, no mesmo formato do painel de climas: cada período liga ou desliga no filtro das zonas. */
export const MapTimeOfDayPanel = ({ activeTimes, onToggleTime, onClearTimes }: MapTimeOfDayPanelProps) => {
  const { isMobile } = usePlatform();
  const [isExpanded, setIsExpanded] = useState(false);
  const isClear = activeTimes.length === 0;

  if (isMobile && !isExpanded) {
    // Só um período ligado: o botão recolhido mostra o ícone dele; nenhum ou vários, o relógio padrão.
    const active = activeTimes.length === 1 ? TIMES_OF_DAY.find((time) => time.value === activeTimes[0]) : undefined;
    return (
      <Paper
        elevation={4}
        sx={{
          backgroundColor: "designTokens.colors.glassBg",
          backdropFilter: "blur(16px)",
          borderRadius: "50%",
          border: 1,
          borderColor: "divider",
          p: 0.5,
          width: 44,
          height: 44,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <IconButton onClick={() => setIsExpanded(true)} sx={{ width: 40, height: 40 }}>
          {active ? active.icon : <ScheduleIcon sx={{ color: "primary.main" }} />}
        </IconButton>
      </Paper>
    );
  }

  return (
    <Fade in={true}>
      <Paper
        elevation={4}
        sx={{
          backgroundColor: "designTokens.colors.glassBg",
          backdropFilter: "blur(16px)",
          borderRadius: 2,
          border: 1,
          borderColor: "divider",
          p: 1,
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
          position: "relative",
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ height: 28 }}>
          <Typography
            variant="caption"
            sx={{
              fontSize: "0.65rem",
              fontWeight: 800,
              textTransform: "uppercase",
              opacity: 0.7,
              ml: 0.5,
              color: "primary.main",
              letterSpacing: 1,
              textAlign: "center",
            }}
          >
            Horário
          </Typography>
          <Stack alignItems="center" spacing={1} direction={"row"}>
            {!isClear && (
              <Tooltip title="Limpar horários">
                <IconButton onClick={onClearTimes} size="small">
                  <ClearIcon color="error" sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
            {isMobile && (
              <IconButton size="small" onClick={() => setIsExpanded(false)} sx={{ p: 0 }}>
                <CloseIcon sx={{ fontSize: 16 }} />
              </IconButton>
            )}
          </Stack>
        </Stack>
        <Stack direction="row" spacing={0.5}>
          {TIMES_OF_DAY.map((time) => {
            const isActive = activeTimes.includes(time.value);
            return (
              <Tooltip key={time.value} title={time.label}>
                <IconButton
                  onClick={() => onToggleTime(time.value)}
                  size="small"
                  sx={{
                    width: 34,
                    height: 34,
                    bgcolor: isActive ? "rgba(255, 255, 255, 0.15)" : "transparent",
                    border: 1,
                    borderColor: isActive ? "primary.main" : "transparent",
                    borderRadius: 1.5,
                    transition: "all 0.2s",
                    opacity: isActive ? 1 : 0.6,
                    filter: isActive ? "none" : "grayscale(50%)",
                    "&:hover": { bgcolor: "rgba(255, 255, 255, 0.2)", transform: "translateY(-1px)" },
                  }}
                >
                  {time.icon}
                </IconButton>
              </Tooltip>
            );
          })}
        </Stack>
      </Paper>
    </Fade>
  );
};
