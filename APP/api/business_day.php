<?php

function business_day_key(?string $value = null): string
{
    $timezone = new DateTimeZone('America/Santiago');
    try {
        $date = $value === null || trim($value) === '' ? new DateTime('now', $timezone) : new DateTime($value, $timezone);
    } catch (Throwable $error) {
        $date = new DateTime('now', $timezone);
    }
    $date->setTimezone($timezone);
    if ((int) $date->format('H') < 5) $date->modify('-1 day');
    return $date->format('Y-m-d');
}

