export const assumptions = {
  packPrice: 1990, packAnalyses: 5, pilotPrice: 79900, pilotAnalyses: 150,
  participants: 50, pilotDays: 30, vat: 19, commission: 3, analysisCost: 10,
  support: 40000, buyerAcquisition: 500, pilotAcquisition: 10000, fixedCosts: 250000,
}

type Assumptions = typeof assumptions

export const initialScenarios = [
  { name: 'Conservador', pilots: 2, packs: 50 },
  { name: 'Base', pilots: 5, packs: 100 },
  { name: 'Expansión', pilots: 10, packs: 200 },
]

type PackInputs = Pick<Assumptions, 'packPrice' | 'packAnalyses' | 'vat' | 'commission' | 'analysisCost'>

export const launchAssumptions = {
  fixedCosts: 0, cashBudget: 10000, packPrice: assumptions.packPrice,
  packAnalyses: assumptions.packAnalyses, vat: assumptions.vat, commission: assumptions.commission,
  analysisCost: assumptions.analysisCost, acquisitionSpend: 0, founderWork: 0,
  freeUsers: 20, analysesPerUser: 1, trials: 1, trialDays: 14, trialParticipants: 10, trialAnalyses: 30,
  paidPilots: 0, pilotPrice: assumptions.pilotPrice, pilotAnalyses: assumptions.pilotAnalyses, pilotCashCost: 0,
}

export const launchScenarios = [
  { name: 'Sin ventas de packs', packs: 0 },
  { name: 'Cinco packs', packs: 5 },
  { name: 'Diez packs', packs: 10 },
]

function packEconomics(input: PackInputs) {
  return {
    netRevenue: input.packPrice / (1 + input.vat / 100),
    cashCost: input.packPrice * input.commission / 100 + input.packAnalyses * input.analysisCost,
  }
}

function minimumPacks(remaining: number, packMargin: number) {
  return remaining <= 0 ? 0 : packMargin > 0 ? Math.ceil(remaining / packMargin) : null
}

export function projectLaunch(input: typeof launchAssumptions, packs: number) {
  const pack = packEconomics(input)
  const freeAnalyses = input.freeUsers * input.analysesPerUser + input.trials * input.trialAnalyses
  const otherAnalyses = freeAnalyses + input.paidPilots * input.pilotAnalyses
  const otherExpenses = input.fixedCosts + input.acquisitionSpend + otherAnalyses * input.analysisCost +
    input.paidPilots * input.pilotCashCost
  const pilotRevenue = input.paidPilots * input.pilotPrice
  const cashExpenses = otherExpenses + packs * pack.cashCost
  const netRevenue = pilotRevenue + packs * pack.netRevenue
  return {
    analyses: otherAnalyses + packs * input.packAnalyses,
    cashExpenses,
    netRevenue,
    cashResult: netRevenue - cashExpenses,
    budgetAvailable: input.cashBudget - cashExpenses,
    breakEvenPacks: minimumPacks(otherExpenses - pilotRevenue, pack.netRevenue - pack.cashCost),
  }
}

export function project(input: Assumptions, pilots: number, packs: number) {
  const { netRevenue: packRevenue, cashCost } = packEconomics(input)
  const packCost = cashCost + input.buyerAcquisition
  const pilotCost = input.pilotAnalyses * input.analysisCost + input.support + input.pilotAcquisition
  const packMargin = packRevenue - packCost
  const netRevenue = pilots * input.pilotPrice + packs * packRevenue
  const variableCosts = pilots * pilotCost + packs * packCost
  const contribution = netRevenue - variableCosts
  const remaining = input.fixedCosts - pilots * (input.pilotPrice - pilotCost)
  return {
    netRevenue, variableCosts, totalCosts: variableCosts + input.fixedCosts, contribution,
    operatingResult: contribution - input.fixedCosts,
    breakEvenPacks: minimumPacks(remaining, packMargin),
  }
}

export function projectAds(completed: number, revenuePerThousand: number, redemptionPercent: number, analysisCost: number) {
  const revenue = completed * revenuePerThousand / 1000
  const cost = completed * redemptionPercent / 100 * analysisCost
  return { revenue, cost, contribution: revenue - cost }
}
