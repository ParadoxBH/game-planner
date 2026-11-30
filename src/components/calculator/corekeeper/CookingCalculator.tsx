import { useMemo, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  FormControlLabel,
  LinearProgress,
  Link,
  Paper,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { ExpandLess, ExpandMore } from "@mui/icons-material";
import { MAX_PAGE_SIZE, type AttributeDefinition, type ItemDocument } from "../../../api/content";
import { and, rule } from "../../../api/query";
import { contentRoute } from "../../../api/references";
import { useAttributeDefinitions, useContentList } from "../../../api/useContent";
import { useStoredState } from "../../../hooks/useCollectedMembers";
import { ContentIcon } from "../../common/ContentIcon";
import { StyledContainer } from "../../common/StyledContainer";
import {
  allDishes,
  decimalConditions,
  effectValue,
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

/** "N% de dano" com o valor no lugar do N; sem definição, o código do efeito. */
function effectText(effect: CookingEffect, definitions: Map<string, AttributeDefinition>): string {
  const label = definitions.get(`cooked_${effect.condition}`)?.label ?? definitions.get(`eat_${effect.condition}`)?.label;
  const number = effect.value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const value = effect.value > 0 ? `+${number}` : number;
  if (!label) return `${effect.condition}: ${value}`;
  return label.includes("N") ? label.replace("N", value) : `${label}: ${value}`;
}

function conditionLabel(condition: string, definitions: Map<string, AttributeDefinition>): string {
  const label = definitions.get(`cooked_${condition}`)?.label;
  return label ? label.replace(/^\+?N%?\s*(de\s+)?/i, "").replace(/\bN\b/, "").trim() || label : condition;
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
  const [inventoryOpen, setInventoryOpen] = useState(true);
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

  const effectOptions = useMemo(() => {
    const all = new Set<string>();
    ingredients.forEach((ingredient) => ingredient.effects.forEach((effect) => all.add(effect.condition)));
    return [...all].filter((c) => !BASIC_EFFECTS.has(c)).sort((a, b) => conditionLabel(a, definitions).localeCompare(conditionLabel(b, definitions)));
  }, [ingredients, definitions]);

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

  return (
    <StyledContainer
      title="Panela: receitas e bônus"
      label="Todas as combinações de dois ingredientes, com o prato e os bônus calculados pela fórmula do jogo."
    >
      <Stack spacing={2}>
        {loading && <CircularProgress sx={{ alignSelf: "center" }} />}
        {!loading && ingredients.length === 0 && (
          <Alert severity="info">Nenhum ingrediente com dados de culinária neste jogo. Envie os dados pelo minerador do Core Keeper.</Alert>
        )}

        {ingredients.length > 0 && (
          <>
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack spacing={1.5}>
                <Autocomplete
                  multiple
                  options={effectOptions}
                  value={wanted}
                  onChange={(_, value) => {
                    setWanted(value);
                    setShown(PAGE);
                  }}
                  getOptionLabel={(condition) => conditionLabel(condition, definitions)}
                  renderInput={(params) => (
                    <TextField {...params} label="Bônus de interesse" placeholder="Ex.: dano corpo a corpo, vida máxima..." size="small" />
                  )}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
                  <TextField
                    size="small"
                    label="Buscar ingrediente ou prato"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setShown(PAGE);
                    }}
                    sx={{ flex: 1 }}
                  />
                  <Tooltip title="Raridade do prato: rara multiplica os bônus por 1,25 e épica por 1,5 (permanentes não mudam).">
                    <ToggleButtonGroup size="small" exclusive value={rarity} onChange={(_, value) => value && setRarity(value)}>
                      {(Object.keys(RARITY_MULTIPLIER) as DishRarity[]).map((r) => (
                        <ToggleButton key={r} value={r}>
                          {RARITY_LABELS[r]}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Tooltip>
                  <FormControlLabel
                    control={<Switch checked={onlyOwned} onChange={(event) => setOnlyOwned(event.target.checked)} />}
                    label={`Só com os meus (${owned.length})`}
                  />
                </Stack>
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack direction="row" alignItems="center" spacing={1} useFlexGap flexWrap="wrap">
                <Button size="small" onClick={() => setInventoryOpen((open) => !open)} endIcon={inventoryOpen ? <ExpandLess /> : <ExpandMore />}>
                  Meus ingredientes ({owned.length} de {ingredients.length})
                </Button>
                <Box flex={1} minWidth={0} />
                <Button size="small" onClick={() => setOwned(ingredients.map((i) => i.item.extId))}>
                  Marcar todos
                </Button>
                <Button size="small" color="inherit" onClick={() => setOwned([])}>
                  Limpar
                </Button>
              </Stack>
              <Collapse in={inventoryOpen}>
                <Typography variant="caption" color="text.secondary" component="p" textAlign="left">
                  Clique nos ingredientes que você tem no jogo. Fica salvo neste navegador.
                </Typography>
                {byType.map(([type, list]) => (
                  <Box key={type} mt={1} textAlign="left">
                    <Typography variant="overline" color="text.secondary">
                      {TYPE_LABELS[type] ?? type}
                    </Typography>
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
                ))}
              </Collapse>
            </Paper>

            <Typography variant="body2" color="text.secondary" textAlign="left">
              {ranked.length} combinações
              {wanted.length > 0 && " com algum dos bônus escolhidos, da melhor para a pior"}
              {onlyOwned && " usando só os seus ingredientes"}.
            </Typography>
            {onlyOwned && owned.length === 0 && <Alert severity="info">Marque em "Meus ingredientes" o que você tem.</Alert>}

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
              <Button onClick={() => setShown((n) => n + PAGE)} sx={{ alignSelf: "center" }}>
                Mostrar mais ({ranked.length - shown} restantes)
              </Button>
            )}
          </>
        )}
      </Stack>
    </StyledContainer>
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
    <Paper variant="outlined" sx={{ p: 1.25 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: { sm: 260 } }}>
          <ContentIcon mediaId={iconOf(food)} alt={foodName} size={40} />
          <Box>
            <Link component={RouterLink} to={contentRoute(gameId, "item", dish.foodId) ?? "#"} underline="hover" fontWeight="bold">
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
        </Stack>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, flex: 1 }}>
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
              />
            );
          })}
        </Box>
        {score !== null && (
          <Tooltip title="Quanto dos bônus escolhidos este prato dá, comparado ao melhor prato do jogo em cada um (100% = o melhor em todos).">
            <Box sx={{ minWidth: 90 }}>
              <Typography variant="caption" color="text.secondary">
                {Math.round(score * 100)}%
              </Typography>
              <LinearProgress variant="determinate" value={score * 100} />
            </Box>
          </Tooltip>
        )}
      </Stack>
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
