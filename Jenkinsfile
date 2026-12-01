// Jenkins pipeline: build and test on every run; deploy to EC2 only when you ask for it
// (Build with Parameters > DEPLOY_TO_EC2). Mirrors .github/workflows/ci.yml and deploy-ec2.yml.
//
// The Jenkins agent needs:
//   - JDK 25
//   - Docker, usable by the user that runs the agent (the tests use Testcontainers)
//   - AWS CLI v2 and AWS credentials, for the deploy stage only. They come from the default
//     credential chain, e.g. an instance role if Jenkins runs on EC2. Never put keys in this file.
//     deploy/iam/github-deploy-policy.json lists permissions for GitHub's deploy role and is a
//     starting point for the Jenkins identity.
// Plugins: Pipeline, Git, JUnit and Timestamper (all in Jenkins' "suggested plugins").
//
// Local setup with everything above except AWS: jenkins/docker-compose.yml, see docs/JENKINS-SETUP.md.

pipeline {
    agent any

    parameters {
        booleanParam(name: 'DEPLOY_TO_EC2', defaultValue: false,
                     description: 'After a successful build, deploy the jar to the EC2 instance tagged App=notes-app')
        string(name: 'S3_BUCKET', defaultValue: '', trim: true,
               description: 'Bucket for the release jar. Blank means notes-app-<account-id>')
    }

    options {
        timestamps()
        timeout(time: 30, unit: 'MINUTES')
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '3'))
    }

    environment {
        AWS_REGION = 'us-east-1'
    }

    stages {
        stage('Check tools') {
            steps {
                sh '''
                    java -version
                    docker info --format 'Docker {{.ServerVersion}}'
                '''
            }
        }

        stage('Build and test') {
            steps {
                sh './gradlew --no-daemon clean build'
            }
            post {
                always {
                    junit testResults: 'build/test-results/test/*.xml', allowEmptyResults: true
                }
                success {
                    archiveArtifacts artifacts: 'build/libs/notes-app.jar', fingerprint: true
                }
            }
        }

        stage('Docker image') {
            // Only on main, and only in a Multibranch Pipeline job (that's where `branch` works).
            // Proves the Dockerfile still builds; nothing is pushed anywhere.
            when { branch 'main' }
            steps {
                sh 'docker build -t notes-app:${BUILD_NUMBER} -t notes-app:latest .'
            }
        }

        stage('Deploy to EC2') {
            when {
                expression { params.DEPLOY_TO_EC2 }
            }
            steps {
                // Single quotes on purpose: the shell expands the variables, not Groovy,
                // so a parameter value is never pasted into the script text.
                sh '''
                    set -eu

                    BUCKET="${S3_BUCKET:-}"
                    if [ -z "$BUCKET" ]; then
                        ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
                        BUCKET="notes-app-$ACCOUNT_ID"
                    fi
                    # The name ends up in a command that runs as root on the instance.
                    case "$BUCKET" in
                        *[!a-z0-9.-]*) echo "Invalid bucket name"; exit 1 ;;
                    esac

                    INSTANCE_ID=$(aws ec2 describe-instances \
                        --filters "Name=tag:App,Values=notes-app" "Name=instance-state-name,Values=running" \
                        --query 'Reservations[0].Instances[0].InstanceId' --output text)
                    if [ "$INSTANCE_ID" = "None" ]; then
                        echo "No running instance tagged App=notes-app. Start it first."
                        exit 1
                    fi

                    aws s3 cp build/libs/notes-app.jar "s3://$BUCKET/releases/notes-app.jar"

                    CMD_ID=$(aws ssm send-command --instance-ids "$INSTANCE_ID" \
                        --document-name AWS-RunShellScript \
                        --parameters "commands=[\\"sudo /opt/notes-app/deploy.sh $BUCKET\\"]" \
                        --query 'Command.CommandId' --output text)

                    # The waiter fails on a failed command; show the output first, then check the status.
                    aws ssm wait command-executed --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" || true
                    aws ssm get-command-invocation --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" \
                        --query '{Status:Status,Output:StandardOutputContent,Error:StandardErrorContent}' --output yaml
                    STATUS=$(aws ssm get-command-invocation --command-id "$CMD_ID" --instance-id "$INSTANCE_ID" \
                        --query Status --output text)
                    [ "$STATUS" = "Success" ]
                '''
            }
        }
    }
}
