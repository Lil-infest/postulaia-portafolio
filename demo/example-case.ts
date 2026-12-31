import type { Requirement } from '../shared/advanced.ts'

export const documents = {
  cv: 'Preparé consultas SQL. Usé Git en proyectos. Completé un taller básico de Python. Sin experiencia en Docker. Presenté reportes al equipo.',
  job: 'Esencial: consultas SQL y control de versiones con Git. Deseable: automatización con Python y contenedores Docker. Complementario: comunicación con el equipo.',
}

function requirement(name: string, importance: Requirement['importance'], match: Requirement['match'], jobQuote: string,
  cvQuote: string, justification: string, recommendation: string | null = null): Requirement {
  return { name, importance, match, jobQuote, cvQuote, description: jobQuote, justification, recommendation }
}
export const fixture = {
  exceedsLimit: false,
  requirements: [
    requirement('SQL', 'esencial', 'demostrada', 'consultas SQL', 'Preparé consultas SQL.', 'El CV describe el uso de consultas.'),
    requirement('Git', 'esencial', 'demostrada', 'control de versiones con Git', 'Usé Git en proyectos.', 'El CV documenta el uso de Git en proyectos.'),
    requirement('Python', 'deseable', 'parcial', 'automatización con Python', 'Completé un taller básico de Python.', 'El taller acredita formación inicial. Falta un ejemplo de automatización.', 'Describe un script de automatización si has desarrollado alguno.'),
    requirement('Docker', 'deseable', 'sin evidencia', 'contenedores Docker', 'Sin experiencia en Docker.', 'La mención indica explícitamente falta de experiencia práctica.', 'Una práctica con contenedores permitiría documentar un primer proyecto.'),
    requirement('Comunicación', 'complementario', 'demostrada', 'comunicación con el equipo', 'Presenté reportes al equipo.', 'Se describe una actividad concreta de comunicación.'),
  ],
  warnings: ['Caso ficticio preparado para comprobar el flujo.'],
}
