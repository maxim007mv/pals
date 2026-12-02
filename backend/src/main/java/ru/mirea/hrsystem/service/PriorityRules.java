package ru.mirea.hrsystem.service;

import java.math.BigDecimal;

public final class PriorityRules {
    public static final BigDecimal HIGH_SALARY_MIN = new BigDecimal("200000");
    public static final BigDecimal MEDIUM_SALARY_MIN = new BigDecimal("100000");
    public static final int NEW_VACANCY_DAYS = 7;

    private PriorityRules() {}
}