package ru.mirea.hrsystem.service;

import org.springframework.stereotype.Component;
import ru.mirea.hrsystem.domain.Priority;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

@Component
public class PriorityCalculator {

    public Priority calculate(BigDecimal salaryMin, Instant createdAt) {
        Instant created = createdAt == null ? Instant.now() : createdAt;
        boolean young = created.isAfter(Instant.now().minus(PriorityRules.NEW_VACANCY_DAYS, ChronoUnit.DAYS));
        if (young || (salaryMin != null && salaryMin.compareTo(PriorityRules.HIGH_SALARY_MIN) >= 0)) {
            return Priority.HIGH;
        }
        if (salaryMin != null && salaryMin.compareTo(PriorityRules.MEDIUM_SALARY_MIN) >= 0) {
            return Priority.MEDIUM;
        }
        return Priority.LOW;
    }
}
