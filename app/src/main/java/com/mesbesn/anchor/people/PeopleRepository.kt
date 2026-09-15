package com.mesbesn.anchor.people

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.Person
import com.mesbesn.anchor.data.PersonNote
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/**
 * One line of someone's map, and everything under it.
 *
 * Nothing is derived on the way back up here, unlike a Work goal: a branch
 * about a person does not close when its last line closes, because nothing
 * here closes at all.
 */
data class NoteNode(
    val note: PersonNote,
    val depth: Int,
    val children: List<NoteNode>,
) {
    val title: String get() = note.title
    val reminder: Boolean get() = note.reminder
    val clientId: String get() = note.clientId
}

data class PersonView(
    val person: Person,
    val notes: List<NoteNode>,
    val noteCount: Int,
    val reminderCount: Int,
) {
    val name: String get() = person.name
    val photoUrl: String? get() = person.photoUrl
    val archived: Boolean get() = person.archivedAt != null
    val clientId: String get() = person.clientId
}

data class PeopleView(val people: List<PersonView>) {
    val active: List<PersonView> get() = people.filter { !it.archived }
}

/**
 * People as the phone reads them.
 *
 * The map is written on the website and only there, so this holds no writes
 * at all — the one thing the phone records about People is which reminder it
 * delivered, and that belongs to the alarm rather than to a screen.
 */
class PeopleRepository private constructor(context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    val view: Flow<PeopleView> =
        combine(dao.allPeople(), dao.allPersonNotes()) { people, notes ->
            PeopleView(people.map { person -> build(person, notes) })
        }

    private fun build(person: Person, all: List<PersonNote>): PersonView {
        val mine = all.filter { it.personClientId == person.clientId }
        val byParent = mine.groupBy { it.parentClientId }

        fun nodes(parent: String?, depth: Int): List<NoteNode> =
            byParent[parent].orEmpty()
                .sortedWith(compareBy({ it.position }, { it.title }))
                .map { note -> NoteNode(note, depth, nodes(note.clientId, depth + 1)) }

        return PersonView(
            person = person,
            notes = nodes(null, 0),
            noteCount = mine.size,
            reminderCount = mine.count { it.reminder },
        )
    }

    companion object {
        @Volatile
        private var instance: PeopleRepository? = null

        fun get(context: Context): PeopleRepository =
            instance ?: synchronized(this) {
                instance ?: PeopleRepository(context.applicationContext).also { instance = it }
            }
    }
}
