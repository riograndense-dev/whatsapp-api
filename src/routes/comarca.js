import { sendReportsController } from '../controllers/report-controller.js'
import { maxBase64Length, sendReportsSchema } from '../schemas/report.js'
import sessionRoutes from './session.js'

/** Serviço COMARCA: sessão própria de WhatsApp e envio de relatórios em PDF. */
export default async function comarcaRoutes(app, opts) {
  const { maxReportsPerRequest, maxPdfBytes } = app.config.comarca

  await app.register(sessionRoutes, {
    prefix: '/session',
    publicPrefix: `${opts.prefix}/session`,
    sessionServiceName: 'comarcaSessionService',
    tag: 'comarca'
  })

  app.post('/reports/send', {
    // PDFs em base64 excedem o limite padrão de 1 MiB do Fastify.
    bodyLimit: maxReportsPerRequest * maxBase64Length(maxPdfBytes) + 64 * 1024,
    schema: sendReportsSchema({ maxReports: maxReportsPerRequest, maxPdfBytes })
  }, sendReportsController)
}
