// Gives every news without an edition one: MFF26 for all news made before editions existed on news,
// the "Open call 2027" draft → MFF27. Idempotent. From backend/:
//   npx sanity exec seed/news-editions.js --with-user-token
import {getCliClient} from 'sanity/cli'

const client = getCliClient({apiVersion: '2026-04-27'}).withConfig({perspective: 'raw'}) // raw: drafts too
const ed2026 = await client.fetch(`*[_type == "edition" && year == 2026 && !(_id in path('drafts.**'))][0]._id`)
const ed2027 = await client.fetch(`*[_type == "edition" && year == 2027 && !(_id in path('drafts.**'))][0]._id`)
const newses = await client.fetch(`*[_type == "news" && !defined(edition)]{_id, "slug": slug.current}`)
const tx = client.transaction()
for (const {_id, slug} of newses) {
	const ref = slug === 'open-call-2027' ? ed2027 : ed2026
	tx.patch(_id, (p) => p.set({edition: {_type: 'reference', _ref: ref}}))
}
await tx.commit()
console.log(`${newses.length} news given an edition`)
