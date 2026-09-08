package com.mesbesn.anchor.goals

import android.content.Context
import com.mesbesn.anchor.data.AnchorDatabase
import com.mesbesn.anchor.data.GoalActiveStep
import com.mesbesn.anchor.data.GoalStar
import com.mesbesn.anchor.data.GoalSummary
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

data class GoalView(
    val goal: GoalSummary,
    val active: List<GoalActiveStep>,
    val starred: List<GoalStar>,
) {
    val title: String get() = goal.title
    val placed: Boolean get() = goal.placed
    val groupLabel: String? get() = goal.groupLabel
}

data class GoalsView(val goals: List<GoalView>) {
    /** Everything starred, across every goal. What the weekly reminder counts. */
    val starred: List<GoalStar> get() = goals.flatMap { it.starred }
}

/**
 * Goals as the phone reads them.
 *
 * A cached summary and nothing more. The ladder is a desk thing worked
 * through with books open, and the phone's job here is the two parts that
 * survive being away from the desk: seeing what you said you were working on,
 * and being handed the problems that beat you once a week.
 */
class GoalsRepository private constructor(context: Context) {

    private val dao = AnchorDatabase.get(context).dao()

    val view: Flow<GoalsView> =
        combine(
            dao.allGoalSummaries(),
            dao.allGoalActiveSteps(),
            dao.allGoalStars(),
        ) { goals, steps, stars ->
            GoalsView(
                goals.map { goal ->
                    GoalView(
                        goal = goal,
                        active = steps.filter { it.goalSlug == goal.slug },
                        starred = stars.filter { it.goalSlug == goal.slug },
                    )
                },
            )
        }

    companion object {
        @Volatile
        private var instance: GoalsRepository? = null

        fun get(context: Context): GoalsRepository =
            instance ?: synchronized(this) {
                instance ?: GoalsRepository(context.applicationContext).also { instance = it }
            }
    }
}
