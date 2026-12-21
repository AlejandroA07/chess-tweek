package com.chesstweek;

import org.springframework.web.bind.annotation.RestController;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import com.tngtech.archunit.library.freeze.FreezingArchRule;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

@AnalyzeClasses(packages = "com.chesstweek", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {

    // Target shape: layered business modules (ADR 0011, docs/specs/platform-upgrade.md).
    private static final String MODULES = "com.chesstweek.[accounts|games|puzzles|openings|practice]";
    private static final String LAYERS = "[api|web|application|domain|infrastructure]";

    // The application root: startup, plus the request guard every controller uses (web).
    private static final DescribedPredicate<JavaClass> IN_TARGET_STRUCTURE = resideInAnyPackage(
            "com.chesstweek",
            "com.chesstweek.web..",
            "com.chesstweek.shared..",
            MODULES + "." + LAYERS + "..");

    // Classes still in today's packages are listed in src/test/archunit-baseline and allowed; a new
    // class there fails. An ordinary run never changes the baseline, and a listed class that has
    // moved fails it too, so each module move shrinks the baseline in the same change with:
    //   ./mvnw test -Dtest=ArchitectureTest -Darchunit.freeze.store.default.allowStoreUpdate=true
    // A violation names only the class, so a change to the allowed packages keeps the baseline.
    // The baseline and this rule's freeze are deleted when it is empty. The other rules below have
    // no baseline: nothing breaks them today, so they hold strictly.
    @ArchTest
    static final ArchRule code_lives_in_the_target_modules = FreezingArchRule.freeze(classes()
            .that().areTopLevelClasses()
            .should(liveInTheTargetStructure())
            .as("Production code lives in the application root, shared, or a layer of a business module"));

    @ArchTest
    static final ArchRule module_layers_call_only_downward = layeredArchitecture()
            .consideringOnlyDependenciesInLayers()
            .withOptionalLayers(true)
            .layer("Api").definedBy(MODULES + ".api..")
            .layer("Web").definedBy(MODULES + ".web..")
            .layer("Application").definedBy(MODULES + ".application..")
            .layer("Domain").definedBy(MODULES + ".domain..")
            .layer("Infrastructure").definedBy(MODULES + ".infrastructure..")
            .whereLayer("Web").mayNotBeAccessedByAnyLayer()
            .whereLayer("Application").mayOnlyBeAccessedByLayers("Web", "Infrastructure")
            .whereLayer("Domain").mayOnlyBeAccessedByLayers("Application", "Infrastructure")
            .whereLayer("Infrastructure").mayNotBeAccessedByAnyLayer();

    @ArchTest
    static final ArchRule domain_is_plain_java = noClasses()
            .that().resideInAPackage(MODULES + ".domain..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "org.springframework..",
                    "java.sql..",
                    "javax.sql..",
                    "java.net..",
                    "com.zaxxer.hikari..")
            .allowEmptyShould(true);

    @ArchTest
    static final ArchRule accounts_is_used_only_through_its_api = usedOnlyThroughItsApi("accounts");

    @ArchTest
    static final ArchRule games_is_used_only_through_its_api = usedOnlyThroughItsApi("games");

    @ArchTest
    static final ArchRule puzzles_is_used_only_through_its_api = usedOnlyThroughItsApi("puzzles");

    @ArchTest
    static final ArchRule openings_is_used_only_through_its_api = usedOnlyThroughItsApi("openings");

    @ArchTest
    static final ArchRule practice_is_used_only_through_its_api = usedOnlyThroughItsApi("practice");

    @ArchTest
    static final ArchRule business_modules_use_old_packages_only_through_their_public_classes = noClasses()
            .that().resideInAPackage(MODULES + "..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..identity.internal..",
                    "..gamereview.internal..",
                    "..training.internal..",
                    "..composition..")
            .allowEmptyShould(true);

    // Today's packages, until each moves into a business module.

    @ArchTest
    static final ArchRule shared_does_not_depend_on_features_or_composition = noClasses()
            .that().resideInAPackage("..shared..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..identity..", "..gamereview..", "..training..", "..composition..", MODULES + "..");

    @ArchTest
    static final ArchRule identity_does_not_reach_other_modules = noClasses()
            .that().resideInAPackage("..identity..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..gamereview..", "..training..", "..composition..")
            .allowEmptyShould(true);

    @ArchTest
    static final ArchRule game_review_does_not_reach_other_modules = noClasses()
            .that().resideInAPackage("..gamereview..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..identity..", "..training..", "..composition..")
            .allowEmptyShould(true);

    @ArchTest
    static final ArchRule training_does_not_reach_other_modules = noClasses()
            .that().resideInAPackage("..training..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..identity..", "..gamereview..", "..composition..")
            .allowEmptyShould(true);

    @ArchTest
    static final ArchRule composition_uses_only_public_feature_packages = noClasses()
            .that().resideInAPackage("..composition..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..identity.internal..", "..gamereview.internal..", "..training.internal..");

    // Both shapes.

    @ArchTest
    static final ArchRule database_access_stays_in_owned_persistence_packages = noClasses()
            .that().resideOutsideOfPackages(
                    "..shared.database..",
                    "..identity.internal.persistence..",
                    MODULES + ".infrastructure..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "java.sql..",
                    "javax.sql..",
                    "org.flywaydb..",
                    "org.sqlite..",
                    "org.springframework.jdbc..",
                    "com.zaxxer.hikari..");

    @ArchTest
    static final ArchRule only_approved_local_adapters_start_processes = noClasses()
            .that().doNotHaveFullyQualifiedName(
                    "com.chesstweek.games.infrastructure.NativeEngineProcessLauncher")
            .and().doNotHaveFullyQualifiedName(
                    "com.chesstweek.games.infrastructure.NativeEngineProcessLauncher$NativeProcess")
            .should().dependOnClassesThat().haveFullyQualifiedName("java.lang.ProcessBuilder")
            .orShould().dependOnClassesThat().haveFullyQualifiedName("java.lang.Process")
            .orShould().dependOnClassesThat().haveFullyQualifiedName("java.lang.Runtime");

    @ArchTest
    static final ArchRule web_controllers_stay_in_web_packages = classes()
            .that().areAnnotatedWith(RestController.class)
            .should().resideInAnyPackage("..composition.web..", MODULES + ".web..");

    @ArchTest
    static final ArchRule the_request_guard_depends_on_no_feature_code = noClasses()
            .that().resideInAPackage("com.chesstweek.web..")
            .should().dependOnClassesThat().resideInAnyPackage(
                    "..composition..", "..gamereview..", "..training..", MODULES + "..");

    private static ArchCondition<JavaClass> liveInTheTargetStructure() {
        return new ArchCondition<>("live in the application root, shared, or a layer of a business module") {
            @Override
            public void check(JavaClass javaClass, ConditionEvents events) {
                if (!IN_TARGET_STRUCTURE.test(javaClass)) {
                    events.add(SimpleConditionEvent.violated(
                            javaClass, "Class <" + javaClass.getName() + "> is outside the target structure"));
                }
            }
        };
    }

    private static ArchRule usedOnlyThroughItsApi(String module) {
        String root = "com.chesstweek." + module;
        return noClasses()
                .that().resideOutsideOfPackage(root + "..")
                .should().dependOnClassesThat().resideInAnyPackage(
                        root + ".[web|application|domain|infrastructure]..")
                .because("other code uses a business module only through its api package (ADR 0011)")
                .allowEmptyShould(true);
    }
}
