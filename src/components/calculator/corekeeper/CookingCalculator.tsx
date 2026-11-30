import { useMemo, useState, type ReactNode } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  alpha,
  Alert,
  Autocomplete,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  Link,
  Paper,
  Popover,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material";
import { FilterList, Search } from "@mui/icons-material";
import { MAX_PAGE_SIZE, type AttributeDefinition, type ItemDocument } from "../../../api/content";
import { and, rule } from "../../../api/query";
import { contentRoute } from "../../../api/references";
import { useAttributeDefinitions, useContentList } from "../../../api/useContent";
import { useStoredState } from "../../../hooks/useCollectedMembers";
import { ContentIcon } from "../../common/ContentIcon";
import { MENU_PAPER_SX } from "../../common/menuPaper";
import { StyledContainer } from "../../common/StyledContainer";
import {
  allDishes,
  decimalConditions,
  effectValue,
  isPermanent,
  RARITY_MULTIPLIER,
  scoreDishes,
  toIngredient,
  type CookingEffect,
  type Dish,
  type DishRarity,
  type Ingredient,
} from "./cooking";

const PAGE = 40;

const TYPE_LABELS: Record<string, string> = { plant: "Plantas", fish: "Peixes", meat: "Carnes" };

const RARITY_LABELS: Record<DishRarity, string> = { common: "Comum", rare: "Raro", epic: "Épico" };

/** Efeitos que todo prato tem: não servem para escolher, só poluem a lista de bônus. */
const BASIC_EFFECTS = new Set(["hunger_addition"]);

function iconOf(item: ItemDocument | undefined): string | null {
  return item?.media.find((link) => link.usage === "icon")?.mediaId ?? null;
}

function formatDuration(seconds: number | null): string | null {
  if (!seconds) return null;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

/**
 * Tipo do efeito, para separar os que o jogo escreve igual: "vida máxima" existe temporária, permanente e como
 * bônus únicos de comida rara (Coração da Hidra do Vazio, Náutilo Estelar...), que usam o mesmo texto.
 */
function permanenceSuffix(condition: string): string {
  if (condition.endsWith("_buff")) return "permanente, efeito único";
  if (isPermanent(condition)) return "permanente";
  return "";
}

/** "N% de dano" com o valor no lugar do N; permanentes ganham a marca, como no jogo. */
function effectText(effect: CookingEffect, definitions: Map<string, AttributeDefinition>): string {
  const label = definitions.get(`cooked_${effect.condition}`)?.label ?? definitions.get(`eat_${effect.condition}`)?.label;
  const number = effect.value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const value = effect.value > 0 ? `+${number}` : number;
  const suffix = permanenceSuffix(effect.condition);
  const text = !label ? `${effect.condition}: ${value}` : label.includes("N") ? label.replace("N", value) : `${label}: ${value}`;
  return suffix ? `${text} (${suffix})` : text;
}

/**
 * Nome do bônus no filtro: o texto sem o valor, mantendo o "%" (proteção e proteção % são efeitos diferentes) e a
 * marca de permanente.
 */
function conditionLabel(condition: string, definitions: Map<string, AttributeDefinition>): string {
  const label = definitions.get(`cooked_${condition}`)?.label;
  if (!label) return condition;
  const percent = /N%/.test(label);
  let name = label.replace(/^[+-]?N%?\s*(de\s+)?/i, "").replace(/\bN%?(?=\s|$)/, "").trim() || label;
  if (percent) name += " (%)";
  const suffix = permanenceSuffix(condition);
  return suffix ? `${name} (${suffix})` : name;
}

/**
 * Panela do Core Keeper: todas as combinações de dois ingredientes com o prato e os bônus, calculados pela fórmula
 * do jogo no navegador (ver cooking.ts). O jogador marca os ingredientes que tem (fica salvo no navegador) e os
 * bônus que procura; a lista se ordena pela soma dos bônus escolhidos.
 */
export function CookingCalculator() {
  const { gameId = "" } = useParams<{ gameId: string }>();
  const [owned, setOwned] = useStoredState<string[]>(`cooking:${gameId}:owned`, []);
  const [wanted, setWanted] = useStoredState<string[]>(`cooking:${gameId}:wanted`, []);
  const [onlyOwned, setOnlyOwned] = useStoredState<boolean>(`cooking:${gameId}:onlyOwned`, false);
  const [rarity, setRarity] = useState<DishRarity>("common");
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);

  const ingredientItems = useContentList<ItemDocument>(gameId, "items", {
    where: and(rule("category", "equal", "cooking_ingredient")),
    size: MAX_PAGE_SIZE,
    sort: "name",
  });
  const foodItems = useContentList<ItemDocument>(gameId, "items", {
    where: and(rule("category", "equal", "cooked_food")),
    size: MAX_PAGE_SIZE,
    sort: "name",
  });
  const definitionsQuery = useAttributeDefinitions(gameId);

  const definitions = useMemo(
    () => new Map((definitionsQuery.data ?? []).map((definition) => [definition.key, definition])),
    [definitionsQuery.data],
  );
  const foods = useMemo(() => new Map((foodItems.data?.content ?? []).map((item) => [item.extId, item])), [foodItems.data]);
  const ingredients = useMemo(
    () => (ingredientItems.data?.content ?? []).map(toIngredient).filter((i): i is Ingredient => i !== null),
    [ingredientItems.data],
  );
  const ownedSet = useMemo(() => new Set(owned), [owned]);

  // Nome de cada bônus no filtro. Se dois efeitos ainda saem com o mesmo nome (os bônus únicos de vida máxima),
  // entra o ingrediente que dá cada um.
  const optionLabels = useMemo(() => {
    const sources = new Map<string, string[]>();
    for (const ingredient of ingredients)
      for (const effect of ingredient.effects) {
        if (BASIC_EFFECTS.has(effect.condition)) continue;
        const list = sources.get(effect.condition) ?? [];
        list.push(ingredient.item.name);
        sources.set(effect.condition, list);
      }
    const base = new Map([...sources.keys()].map((condition) => [condition, conditionLabel(condition, definitions)]));
    const repeated = new Map<string, number>();
    base.forEach((label) => repeated.set(label, (repeated.get(label) ?? 0) + 1));
    return new Map(
      [...base].map(([condition, label]) => [
        condition,
        (repeated.get(label) ?? 0) > 1 ? `${label} — ${(sources.get(condition) ?? []).slice(0, 2).join(", ")}` : label,
      ]),
    );
  }, [ingredients, definitions]);

  const effectOptions = useMemo(
    () => [...optionLabels.keys()].sort((a, b) => optionLabels.get(a)!.localeCompare(optionLabels.get(b)!)),
    [optionLabels],
  );

  // Calculado sobre todos os ingredientes: não muda quando o filtro "só os meus" esconde alguns.
  const decimal = useMemo(() => decimalConditions(ingredients), [ingredients]);

  const usable = useMemo(
    () => (onlyOwned ? ingredients.filter((ingredient) => ownedSet.has(ingredient.item.extId)) : ingredients),
    [ingredients, onlyOwned, ownedSet],
  );

  // Todos os pratos possíveis: a pontuação compara com o melhor do jogo, não só com o melhor do inventário.
  const everyDish = useMemo(() => allDishes(ingredients, rarity, decimal), [ingredients, rarity, decimal]);

  const ranked = useMemo(() => {
    const dishes = onlyOwned ? allDishes(usable, rarity, decimal) : everyDish;
    const term = search.trim().toLowerCase();
    const matches = (dish: Dish) =>
      !term ||
      [dish.primary.item.name, dish.secondary.item.name, foods.get(dish.foodId)?.name ?? dish.foodId].some((name) =>
        name.toLowerCase().includes(term),
      );
    const filtered = dishes.filter(matches);
    if (wanted.length === 0) {
      return filtered
        .sort((a, b) => (foods.get(a.foodId)?.name ?? a.foodId).localeCompare(foods.get(b.foodId)?.name ?? b.foodId))
        .map((dish) => ({ dish, score: 0 }));
    }
    // Basta um dos bônus escolhidos; quem tem mais (e maiores) sobe.
    const scores = scoreDishes(filtered, wanted, everyDish);
    return filtered
      .map((dish) => ({ dish, score: scores.get(dish) ?? 0 }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || effectValue(b.dish, "hunger_addition") - effectValue(a.dish, "hunger_addition"));
  }, [usable, onlyOwned, everyDish, rarity, search, wanted, foods, decimal]);

  const byType = useMemo(() => {
    const groups = new Map<string, Ingredient[]>();
    for (const ingredient of ingredients) {
      const list = groups.get(ingredient.type) ?? [];
      list.push(ingredient);
      groups.set(ingredient.type, list);
    }
    return [...groups.entries()];
  }, [ingredients]);

  const toggleOwned = (extId: string) =>
    setOwned((previous) => (previous.includes(extId) ? previous.filter((id) => id !== extId) : [...previous, extId]));

  const loading = ingredientItems.isLoading || foodItems.isLoading;
  const maxScore = wanted.length;

  const filterCount = wanted.length + (search.trim() ? 1 : 0);

  return (
    <StyledContainer
      title="Panela: receitas e bônus"
      label="Todas as combinações de dois ingredientes, com o prato e os bônus calculados pela fórmula do jogo."
      searchEnd={
        <CookingFilter
          count={filterCount}
          search={search}
          onSearch={(value) => {
            setSearch(value);
            setShown(PAGE);
          }}
          wanted={wanted}
          onWanted={(value) => {
            setWanted(value);
            setShown(PAGE);
          }}
          effectOptions={effectOptions}
          optionLabels={optionLabels}
          onClear={() => {
            setSearch("");
            setWanted([]);
            setShown(PAGE);
          }}
        />
      }
    >
      {loading && <CircularProgress sx={{ alignSelf: "center" }} />}
      {!loading && ingredients.length === 0 && (
        <Alert severity="info">Nenhum ingrediente com dados de culinária neste jogo. Envie os dados pelo minerador do Core Keeper.</Alert>
      )}

      {ingredients.length > 0 && (
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            gap: 2,
            overflow: "hidden",
          }}
        >
          {/* Inventário: largura fixa (500 px, no máximo metade), rolagem só na lista. */}
          <Pane
            sx={{ width: { md: "min(500px, 50%)" }, flexShrink: 0, flex: { xs: 1, md: "none" } }}
            title="Inventário"
            subtitle={`${owned.length} de ${ingredients.length}`}
            action={
              <FormControlLabel
                sx={{ mr: 0 }}
                control={<Switch size="small" checked={onlyOwned} onChange={(event) => setOnlyOwned(event.target.checked)} />}
                label={<Typography variant="body2">Usar somente inventário</Typography>}
              />
            }
          >
            <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mb: 0.5 }}>
              <Button size="small" onClick={() => setOwned(ingredients.map((i) => i.item.extId))}>
                Marcar todos
              </Button>
              <Button size="small" color="inherit" onClick={() => setOwned([])}>
                Limpar
              </Button>
            </Stack>
            {byType.map(([type, list]) => {
              const ownedInType = list.filter((ingredient) => ownedSet.has(ingredient.item.extId)).length;
              const allOwned = ownedInType === list.length;
              const ids = list.map((ingredient) => ingredient.item.extId);
              return (
                <Box key={type} sx={{ mb: 1.5, textAlign: "left" }}>
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography variant="overline" color="text.secondary">
                      {TYPE_LABELS[type] ?? type} ({ownedInType}/{list.length})
                    </Typography>
                    <Button
                      size="small"
                      color="inherit"
                      sx={{ textTransform: "none", color: "text.secondary" }}
                      onClick={() =>
                        setOwned((previous) =>
                          allOwned ? previous.filter((id) => !ids.includes(id)) : [...new Set([...previous, ...ids])],
                        )
                      }
                    >
                      {allOwned ? "Desmarcar" : "Marcar"} {(TYPE_LABELS[type] ?? type).toLowerCase()}
                    </Button>
                  </Stack>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                    {list.map((ingredient) => {
                      const has = ownedSet.has(ingredient.item.extId);
                      return (
                        <Tooltip key={ingredient.item.extId} title={`${ingredient.item.name}${ingredient.alwaysPrimary ? " (dourado: sempre primário)" : ""}`}>
                          <Box
                            component="button"
                            type="button"
                            onClick={() => toggleOwned(ingredient.item.extId)}
                            aria-pressed={has}
                            aria-label={ingredient.item.name}
                            sx={{
                              p: 0.5,
                              lineHeight: 0,
                              cursor: "pointer",
                              borderRadius: 1,
                              border: "2px solid",
                              borderColor: has ? "success.main" : "divider",
                              bgcolor: has ? "action.selected" : "transparent",
                              opacity: has ? 1 : 0.45,
                              transition: "opacity 0.15s",
                              "&:hover": { opacity: 1 },
                            }}
                          >
                            <ContentIcon mediaId={iconOf(ingredient.item)} alt={ingredient.item.name} size={36} />
                          </Box>
                        </Tooltip>
                      );
                    })}
                  </Box>
                </Box>
              );
            })}
          </Pane>

          {/* Receitas: o resto da largura, rolagem só na lista. */}
          <Pane
            sx={{ flex: 1, minWidth: 0 }}
            title="Receitas"
            subtitle={`${ranked.length} combinações${wanted.length > 0 ? ", da melhor para a pior" : ""}`}
            action={
              <Tooltip title="Raridade do prato: rara multiplica os bônus por 1,25 e épica por 1,5 (permanentes não mudam).">
                <ToggleButtonGroup size="small" exclusive value={rarity} onChange={(_, value) => value && setRarity(value)}>
                  {(Object.keys(RARITY_MULTIPLIER) as DishRarity[]).map((r) => (
                    <ToggleButton key={r} value={r}>
                      {RARITY_LABELS[r]}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Tooltip>
            }
          >
            {onlyOwned && owned.length === 0 && (
              <Alert severity="info" sx={{ mb: 1 }}>
                Marque no inventário os ingredientes que você tem.
              </Alert>
            )}
            <Stack spacing={1}>
              {ranked.slice(0, shown).map(({ dish, score }) => (
                <DishCard
                  key={`${dish.primary.item.extId}+${dish.secondary.item.extId}`}
                  gameId={gameId}
                  dish={dish}
                  food={foods.get(dish.foodId)}
                  rarity={rarity}
                  wanted={wanted}
                  score={maxScore > 0 ? score / maxScore : null}
                  definitions={definitions}
                />
              ))}
            </Stack>
            {ranked.length > shown && (
              <Box textAlign="center" mt={1}>
                <Button onClick={() => setShown((n) => n + PAGE)}>Mostrar mais ({ranked.length - shown} restantes)</Button>
              </Box>
            )}
          </Pane>
        </Box>
      )}
    </StyledContainer>
  );
}

/** Painel com cabeçalho fixo (título à esquerda, ação à direita) e conteúdo com rolagem própria. */
function Pane({
  title,
  subtitle,
  action,
  children,
  sx,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  sx?: object;
}) {
  return (
    <Paper variant="outlined" sx={{ display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden", ...sx }}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        spacing={1}
        useFlexGap
        flexWrap="wrap"
        sx={{ px: 1.5, py: 1, borderBottom: "1px solid", borderColor: "divider", flexShrink: 0 }}
      >
        <Stack direction="row" alignItems="baseline" spacing={1}>
          <Typography variant="h6" fontWeight="bold">
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="caption" color="text.secondary">
              {subtitle}
            </Typography>
          )}
        </Stack>
        {action}
      </Stack>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", p: 1.5 }}>{children}</Box>
    </Paper>
  );
}

interface CookingFilterProps {
  count: number;
  search: string;
  onSearch: (value: string) => void;
  wanted: string[];
  onWanted: (value: string[]) => void;
  effectOptions: string[];
  optionLabels: Map<string, string>;
  onClear: () => void;
}

/** Botão de filtro do cabeçalho, igual ao das listagens: abre a busca por ingrediente/prato e os bônus de interesse. */
function CookingFilter({ count, search, onSearch, wanted, onWanted, effectOptions, optionLabels, onClear }: CookingFilterProps) {
  const theme = useTheme();
  const { borderRadius: dtRadius } = theme.designTokens;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const active = count > 0;
  return (
    <>
      <Tooltip title={active ? `${count} ${count === 1 ? "filtro ativo" : "filtros ativos"}` : "Filtros"}>
        <IconButton
          aria-label="Abrir filtros"
          onClick={(event) => setAnchor(event.currentTarget)}
          sx={{
            width: { xs: 40, md: 45 },
            height: { xs: 40, md: 45 },
            borderRadius: dtRadius,
            border: "1px solid",
            borderColor: active ? alpha(theme.palette.primary.main, 0.5) : "divider",
            backgroundColor: active ? alpha(theme.palette.primary.main, 0.1) : "rgba(255, 255, 255, 0.03)",
            color: active ? "primary.main" : "text.secondary",
            "&:hover": {
              borderColor: active ? "primary.main" : "rgba(255, 255, 255, 0.2)",
              backgroundColor: active ? alpha(theme.palette.primary.main, 0.15) : "rgba(255, 255, 255, 0.08)",
            },
          }}
        >
          <Badge badgeContent={count} color="primary" invisible={!active}>
            <FilterList />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { ...MENU_PAPER_SX, width: 420, maxHeight: "min(640px, calc(100vh - 120px))" } } }}
      >
        <Stack spacing={2} sx={{ p: 2 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Stack direction="row" spacing={1} alignItems="center">
              <FilterList fontSize="small" color={active ? "primary" : "inherit"} />
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                Filtros
              </Typography>
              {active && <Chip size="small" color="primary" label={count} />}
            </Stack>
            <Button size="small" onClick={onClear} disabled={!active} sx={{ textTransform: "none" }}>
              Limpar
            </Button>
          </Stack>
          <TextField
            autoFocus
            fullWidth
            size="small"
            placeholder="Buscar ingrediente ou prato..."
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search sx={{ color: "text.disabled", fontSize: "1.2rem" }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Autocomplete
            multiple
            options={effectOptions}
            value={wanted}
            onChange={(_, value) => onWanted(value)}
            getOptionLabel={(condition) => optionLabels.get(condition) ?? condition}
            renderInput={(params) => (
              <TextField {...params} label="Bônus de interesse" placeholder="Ex.: dano corpo a corpo, vida máxima..." size="small" />
            )}
          />
          <Typography variant="caption" color="text.secondary">
            Com bônus escolhidos, as receitas se ordenam pela soma deles; basta o prato ter um.
          </Typography>
        </Stack>
      </Popover>
    </>
  );
}

interface DishCardProps {
  gameId: string;
  dish: Dish;
  food: ItemDocument | undefined;
  rarity: DishRarity;
  wanted: string[];
  /** De 0 a 1; null sem bônus escolhido. */
  score: number | null;
  definitions: Map<string, AttributeDefinition>;
}

function DishCard({ gameId, dish, food, rarity, wanted, score, definitions }: DishCardProps) {
  const foodName = food?.name ?? dish.foodId;
  const effects = [...dish.effects].sort((a, b) => Number(wanted.includes(b.condition)) - Number(wanted.includes(a.condition)));
  return (
    <Paper variant="outlined" sx={{ p: 1.25, minWidth: 0 }}>
      {/* Em cima o prato e a pontuação; embaixo os bônus, quebrando linha: cabe em qualquer largura do painel. */}
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        <ContentIcon mediaId={iconOf(food)} alt={foodName} size={40} />
        <Box sx={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <Link
            component={RouterLink}
            to={contentRoute(gameId, "item", dish.foodId) ?? "#"}
            underline="hover"
            fontWeight="bold"
            sx={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {foodName}
            {rarity !== "common" && ` (${RARITY_LABELS[rarity]})`}
          </Link>
          <Stack direction="row" spacing={0.5} alignItems="center">
            <IngredientIcon gameId={gameId} ingredient={dish.primary} primary />
            <Typography variant="caption">+</Typography>
            <IngredientIcon gameId={gameId} ingredient={dish.secondary} />
            {dish.bothPrimary && <Chip size="small" color="warning" label="x1,15" sx={{ height: 18 }} />}
          </Stack>
        </Box>
        {score !== null && (
          <Tooltip title="Quanto dos bônus escolhidos este prato dá, comparado ao melhor prato do jogo em cada um (100% = o melhor em todos).">
            <Box sx={{ width: 90, flexShrink: 0 }}>
              <Typography variant="caption" color="text.secondary">
                {Math.round(score * 100)}%
              </Typography>
              <LinearProgress variant="determinate" value={score * 100} />
            </Box>
          </Tooltip>
        )}
      </Stack>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1, minWidth: 0 }}>
        {effects.map((effect) => {
          const duration = formatDuration(effect.duration);
          const highlight = wanted.includes(effect.condition);
          return (
            <Chip
              key={effect.condition}
              size="small"
              color={highlight ? "primary" : "default"}
              variant={highlight ? "filled" : "outlined"}
              label={`${effectText(effect, definitions)}${duration ? ` · ${duration}` : ""}`}
              sx={{ maxWidth: "100%" }}
            />
          );
        })}
      </Box>
    </Paper>
  );
}

function IngredientIcon({ gameId, ingredient, primary = false }: { gameId: string; ingredient: Ingredient; primary?: boolean }) {
  return (
    <Tooltip title={`${ingredient.item.name}${primary ? " (primário: define o prato)" : ""}`}>
      <Link component={RouterLink} to={contentRoute(gameId, "item", ingredient.item.extId) ?? "#"} sx={{ lineHeight: 0 }}>
        <ContentIcon mediaId={iconOf(ingredient.item)} alt={ingredient.item.name} size={24} />
      </Link>
    </Tooltip>
  );
}
