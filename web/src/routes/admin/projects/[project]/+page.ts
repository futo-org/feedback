import { loadFeedbackPage } from '#lib/admin/feedback-page.js';
import type { PageLoad } from './$types.js';

export const load = ((event) => loadFeedbackPage(event, event.params.project)) satisfies PageLoad;
