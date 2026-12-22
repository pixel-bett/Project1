<?php

declare(strict_types=1);

// Shared settings for opening hours and room capacity.

// Opening hours: 7:00 AM to 10:00 PM, Monday to Saturday.
const OPEN_TIME = '07:00';
const LAST_BOOKING = '21:30';
const SLOT_MINUTES = 15;

// Days the restaurant is open. 1 = Monday ... 7 = Sunday.
const OPEN_DAYS = [1, 2, 3, 4, 5, 6];

// Maximum guests allowed per time slot.
const GUESTS_PER_SLOT = 15;

// Builds bookable times from opening time to last booking time.
function bookableTimes(): array
{
    $times = [];

    $time = DateTime::createFromFormat('!H:i', OPEN_TIME);
    $last = DateTime::createFromFormat('!H:i', LAST_BOOKING);

    if ($time === false || $last === false) {
        throw new RuntimeException('Invalid restaurant opening hours.');
    }

    if (SLOT_MINUTES < 1 || $time > $last) {
        throw new RuntimeException('Invalid booking time configuration.');
    }

    while ($time <= $last) {
        $times[] = $time->format('g:i A');

        $time->modify('+' . SLOT_MINUTES . ' minutes');
    }

    return $times;
}

// Checks whether the restaurant is open on a valid Y-m-d date.
function isOpenOn(string $date): bool
{
    $parsedDate = DateTime::createFromFormat('!Y-m-d', $date);

    if (
        $parsedDate === false ||
        $parsedDate->format('Y-m-d') !== $date
    ) {
        return false;
    }

    return in_array(
        (int) $parsedDate->format('N'),
        OPEN_DAYS,
        true
    );
}