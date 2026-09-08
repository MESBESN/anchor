package com.mesbesn.anchor.people

import com.mesbesn.anchor.data.Person
import com.mesbesn.anchor.data.PersonNote
import com.mesbesn.anchor.data.PersonReminder

/**
 * Who is reminded next, and which of their sentences goes out.
 *
 * This is a second implementation of the rule in `web/lib/people.ts`, and that
 * is a real cost, paid for the same reason the review ladder pays it: the
 * reminder must be able to fire on a phone that has not spoken to the website
 * today. The cost is kept honest by storing no rotation state on either side.
 * Both replay the same delivered log, so both reach the same answer without
 * agreeing on anything in between.
 *
 * Two rounds of least-recently-used. The person longest unreminded is next,
 * then within them the sentence longest unsent. Never-sent sorts first in
 * both — so someone added today does not wait out the whole cycle, and
 * marking a second line gets you a second sentence rather than a coin toss
 * that keeps landing on the first.
 *
 * A person with no marked line is skipped. Their name on its own is a
 * notification with nothing inside it.
 */
data class DueReminder(
    val personClientId: String,
    val noteClientId: String,
    val personName: String,
    val sentence: String,
)

fun nextReminder(
    people: List<Person>,
    notes: List<PersonNote>,
    delivered: List<PersonReminder>,
): DueReminder? {
    val lastForPerson = mutableMapOf<String, String>()
    val lastForNote = mutableMapOf<String, String>()
    for (row in delivered) {
        val person = lastForPerson[row.personClientId]
        if (person == null || row.sentOn > person) lastForPerson[row.personClientId] = row.sentOn
        val note = lastForNote[row.noteClientId]
        if (note == null || row.sentOn > note) lastForNote[row.noteClientId] = row.sentOn
    }

    val sentencesBy = notes
        .filter { it.reminder && it.title.isNotBlank() }
        .groupBy { it.personClientId }

    // "" sorts before any real date, so never-sent wins on both rounds.
    val person = people
        .filter { it.archivedAt == null && it.deletedAt == null }
        .filter { sentencesBy[it.clientId].orEmpty().isNotEmpty() }
        .minWithOrNull(
            compareBy({ lastForPerson[it.clientId] ?: "" }, { it.position }, { it.clientId }),
        ) ?: return null

    val sentence = sentencesBy[person.clientId].orEmpty()
        .minWithOrNull(
            compareBy({ lastForNote[it.clientId] ?: "" }, { it.position }, { it.clientId }),
        ) ?: return null

    return DueReminder(
        personClientId = person.clientId,
        noteClientId = sentence.clientId,
        personName = person.name,
        sentence = sentence.title,
    )
}
