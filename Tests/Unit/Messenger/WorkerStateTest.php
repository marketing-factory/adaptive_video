<?php

declare(strict_types=1);

namespace Mfd\AdaptiveVideo\Tests\Unit\Messenger;

use Mfd\AdaptiveVideo\Domain\Model\Version;
use Mfd\AdaptiveVideo\Domain\Model\VersionStatus;
use Mfd\AdaptiveVideo\Messenger\WorkerState;
use Mfd\AdaptiveVideo\Processing\EncodingProfile;
use Mfd\AdaptiveVideo\Processing\ProfileSnapshot;
use Symfony\Component\Messenger\Event\WorkerStartedEvent;
use Symfony\Component\Messenger\MessageBusInterface;
use Symfony\Component\Messenger\Worker;
use TYPO3\TestingFramework\Core\Unit\UnitTestCase;

final class WorkerStateTest extends UnitTestCase
{
    private function createVersion(int $createdAt): Version
    {
        return new Version(
            1,
            1,
            str_repeat('a', 40),
            str_repeat('b', 64),
            ProfileSnapshot::create(EncodingProfile::fromArray('default', EncodingProfile::DEFAULT_CONFIGURATION), []),
            '',
            VersionStatus::Processing,
            0,
            '',
            $createdAt,
            0,
        );
    }

    private function start(WorkerState $subject): void
    {
        $subject->onWorkerStarted(new WorkerStartedEvent(new Worker([], $this->createStub(MessageBusInterface::class))));
    }

    public function testIsNeverOutdatedOutsideOfAWorker(): void
    {
        self::assertFalse((new WorkerState())->isOutdatedFor($this->createVersion(time() + 3600)));
    }

    public function testIsOutdatedForVersionsCreatedAfterTheStart(): void
    {
        $subject = new WorkerState();
        $this->start($subject);

        self::assertTrue($subject->isOutdatedFor($this->createVersion(time() + 60)));
    }

    public function testIsNotOutdatedForVersionsCreatedBeforeOrAtTheStart(): void
    {
        $subject = new WorkerState();
        $beforeStart = time();
        $this->start($subject);

        self::assertFalse($subject->isOutdatedFor($this->createVersion($beforeStart - 60)));
        // Same second: a restarted worker must not stop again
        self::assertFalse($subject->isOutdatedFor($this->createVersion($beforeStart)));
    }

    public function testStopIsOnlyRequestedExplicitly(): void
    {
        $subject = new WorkerState();
        self::assertFalse($subject->isStopRequested());

        $subject->requestStop();

        self::assertTrue($subject->isStopRequested());
    }
}
