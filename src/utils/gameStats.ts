export type GameId =
  | 'xo'
  | 'connect4'
  | 'memory'
  | 'speedquiz'
  | 'mario'
  | 'whack'
  | 'wheel'
  | 'treasure'
  | 'tower'
  | 'penalty'
  | 'battleship'
  | 'vault'
  | 'tugofwar'
  | 'defense'
  | 'cardbattle';

export interface GameStatsMap {
  xoWins: number;
  connect4Wins: number;
  memoryWins: number;
  memoryBestMoves: number | null;
  speedQuizBestScore: number;
  speedQuizWins: number;
  marioWins: number;
  marioBestCoins: number;
  whackWins: number;
  whackBestScore: number;
  wheelWins: number;
  wheelBestScore: number;
  treasureWins: number;
  towerWins: number;
  penaltyWins: number;
  battleshipWins: number;
  vaultWins: number;
  tugOfWarWins: number;
  defenseWins: number;
  defenseBestScore: number;
  cardBattleWins: number;
}

const STATS_KEY = 'lessons_mapper_game_stats_v1';

const DEFAULT_STATS: GameStatsMap = {
  xoWins: 0,
  connect4Wins: 0,
  memoryWins: 0,
  memoryBestMoves: null,
  speedQuizBestScore: 0,
  speedQuizWins: 0,
  marioWins: 0,
  marioBestCoins: 0,
  whackWins: 0,
  whackBestScore: 0,
  wheelWins: 0,
  wheelBestScore: 0,
  treasureWins: 0,
  towerWins: 0,
  penaltyWins: 0,
  battleshipWins: 0,
  vaultWins: 0,
  tugOfWarWins: 0,
  defenseWins: 0,
  defenseBestScore: 0,
  cardBattleWins: 0,
};

export function loadGameStats(): GameStatsMap {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<GameStatsMap>;
    return {
      xoWins: typeof parsed.xoWins === 'number' ? parsed.xoWins : 0,
      connect4Wins: typeof parsed.connect4Wins === 'number' ? parsed.connect4Wins : 0,
      memoryWins: typeof parsed.memoryWins === 'number' ? parsed.memoryWins : 0,
      memoryBestMoves: typeof parsed.memoryBestMoves === 'number' ? parsed.memoryBestMoves : null,
      speedQuizBestScore:
        typeof parsed.speedQuizBestScore === 'number' ? parsed.speedQuizBestScore : 0,
      speedQuizWins: typeof parsed.speedQuizWins === 'number' ? parsed.speedQuizWins : 0,
      marioWins: typeof parsed.marioWins === 'number' ? parsed.marioWins : 0,
      marioBestCoins: typeof parsed.marioBestCoins === 'number' ? parsed.marioBestCoins : 0,
      whackWins: typeof parsed.whackWins === 'number' ? parsed.whackWins : 0,
      whackBestScore: typeof parsed.whackBestScore === 'number' ? parsed.whackBestScore : 0,
      wheelWins: typeof parsed.wheelWins === 'number' ? parsed.wheelWins : 0,
      wheelBestScore: typeof parsed.wheelBestScore === 'number' ? parsed.wheelBestScore : 0,
      treasureWins: typeof parsed.treasureWins === 'number' ? parsed.treasureWins : 0,
      towerWins: typeof parsed.towerWins === 'number' ? parsed.towerWins : 0,
      penaltyWins: typeof parsed.penaltyWins === 'number' ? parsed.penaltyWins : 0,
      battleshipWins:
        typeof parsed.battleshipWins === 'number' ? parsed.battleshipWins : 0,
      vaultWins: typeof parsed.vaultWins === 'number' ? parsed.vaultWins : 0,
      tugOfWarWins: typeof parsed.tugOfWarWins === 'number' ? parsed.tugOfWarWins : 0,
      defenseWins: typeof parsed.defenseWins === 'number' ? parsed.defenseWins : 0,
      defenseBestScore:
        typeof parsed.defenseBestScore === 'number' ? parsed.defenseBestScore : 0,
      cardBattleWins:
        typeof parsed.cardBattleWins === 'number' ? parsed.cardBattleWins : 0,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function saveGameStats(updater: (prev: GameStatsMap) => GameStatsMap): GameStatsMap {
  const current = loadGameStats();
  const next = updater(current);
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
