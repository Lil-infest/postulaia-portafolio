import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assumptions, initialScenarios, launchAssumptions, launchScenarios, project, projectAds, projectLaunch } from '../src/finance.ts'

const cents = (value: number) => Number(value.toFixed(2))

test('CR07 calcula ingresos netos, costos, margen y resultado mensual de los tres escenarios', () => {
  assert.deepEqual(initialScenarios.map(({ pilots, packs }) => {
    const result = project(assumptions, pilots, packs)
    return [cents(result.netRevenue), result.variableCosts, result.totalCosts, cents(result.contribution),
      cents(result.operatingResult), result.breakEvenPacks]
  }), [
    [243413.45, 133485, 383485, 109928.45, -140071.55, 182],
    [566726.89, 318470, 568470, 248256.89, -1743.11, 102],
    [1133453.78, 636940, 886940, 496513.78, 246513.78, 0],
  ])
})

test('CR07 verifica el mínimo entero con cinco pilotos y recalcula los supuestos editados', () => {
  assert.equal(project(assumptions, 5, 0).breakEvenPacks, 102)
  assert.ok(project(assumptions, 5, 101).operatingResult < 0)
  assert.ok(project(assumptions, 5, 102).operatingResult >= 0)
  assert.equal(project({ ...assumptions, packPrice: 0 }, 5, 100).breakEvenPacks, null)
  assert.equal(project({ ...assumptions, fixedCosts: 142000 }, 5, 0).breakEvenPacks, 0)
  const edited = project({ ...assumptions, vat: 0, commission: 10, analysisCost: 20 }, 0, 1)
  assert.equal(edited.netRevenue, 1990)
  assert.equal(edited.variableCosts, 799)
})

test('CR07 calcula publicidad por separado y aplica el porcentaje de canje', () => {
  const base = project(assumptions, 5, 100)
  assert.deepEqual(projectAds(1000, 1000, 40, 10), { revenue: 1000, cost: 4000, contribution: -3000 })
  assert.deepEqual(projectAds(0, 1000, 100, 10), { revenue: 0, cost: 0, contribution: 0 })
  assert.deepEqual(project(assumptions, 5, 100), base)
})

test('CR07B proyecta lanzamiento sin ventas y con cinco y diez packs', () => {
  assert.deepEqual(launchScenarios.map(({ packs }) => {
    const result = projectLaunch(launchAssumptions, packs)
    return [result.analyses, cents(result.cashExpenses), cents(result.netRevenue),
      Math.round(result.cashResult), cents(result.budgetAvailable), result.breakEvenPacks]
  }), [
    [50, 500, 0, -500, 9500, 1],
    [75, 1048.5, 8361.34, 7313, 8951.5, 1],
    [100, 1597, 16722.69, 15126, 8403, 1],
  ])
  assert.equal(projectLaunch(launchAssumptions, 5).netRevenue, 5 * (1990 / 1.19))
  assert.ok(projectLaunch(launchAssumptions, 1).cashResult > 0)
})

test('CR07B compara desembolsos brutos con el tope y separa la valorización del trabajo fundador', () => {
  const exact = { ...launchAssumptions, cashBudget: 1597 }
  const result = projectLaunch(exact, 10)
  assert.equal(result.budgetAvailable, 0)
  assert.equal(projectLaunch({ ...exact, cashBudget: 1596 }, 10).budgetAvailable, -1)
  assert.ok(result.cashResult > 0)
  assert.deepEqual(projectLaunch({ ...exact, founderWork: 250000 }, 10), result)
  assert.equal(projectLaunch({ ...exact, cashBudget: 0 }, 0).budgetAvailable, -500)
})

test('CR07B detecta márgenes nulos y negativos y recalcula validación y pilotos pagados', () => {
  const edited = { ...launchAssumptions, packPrice: 50, vat: 0, commission: 0 }
  assert.equal(projectLaunch(edited, 5).breakEvenPacks, null)
  const negative = projectLaunch({ ...edited, packPrice: 49 }, 5)
  assert.equal(negative.breakEvenPacks, null)
  assert.equal(negative.cashResult, -505)
  const paid = projectLaunch({ ...launchAssumptions, freeUsers: 21, analysesPerUser: 2,
    trials: 2, trialAnalyses: 10, paidPilots: 1, pilotCashCost: 1000, acquisitionSpend: 500, fixedCosts: 100 }, 0)
  assert.equal(paid.analyses, 212)
  assert.equal(paid.netRevenue, 79900)
  assert.equal(paid.cashExpenses, 3720)
  assert.equal(paid.breakEvenPacks, 0)
})
